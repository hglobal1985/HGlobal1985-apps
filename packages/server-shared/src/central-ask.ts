/**
 * 對會員中心的請求（串接指令 2026-12-23.1 三、32、檢查清單第 92 項；行動大學、繳作業系統、點餐系統共用同一份）。
 *
 * - 只有 200 的內容、401、403（以及 404、409、422 這類明確的回覆）才是「答案」；
 *   5xx、429、逾時、連線中斷一律是「暫時不知道」，不可以當成沒有權限、沒有職務或已登出，也不可以存進任何快取。
 * - 「只是查詢」的請求（GET 與下面列的查詢類 POST）會自動再問，最多問 3 次；回應有 Retry-After 就照那個秒數等。
 *   要等很久的（429 通常是 60 秒）不站著等：先記下「這位會員的這個網址幾點以前不要再問」，時間到之前直接回同樣的「暫時不知道」，不再送出請求。
 * - 會寫入的請求（其他 POST、PUT、PATCH、DELETE）永遠只送一次：回 5xx 或逾時時可能其實已經寫進去了。
 */
export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** 這個狀態碼是不是「暫時不知道」（0＝沒有回應、逾時、斷線）。 */
export const isUnknown = (status: number | null | undefined): boolean => !status || status >= 500 || status === 429 || status === 408;

/** 內容只是「查詢」的 POST（查名單、問資格、換服務憑證、換登入憑證）：重問不會多做事。 */
const READ_POST = /\/(lookup|resolve-code|service\/token|auth\/refresh|eligibility\/(check|check-batch|team\/related))$/;
export function isReadCall(method: string, path: string): boolean {
  const m = method.toUpperCase();
  return m === "GET" || m === "HEAD" || (m === "POST" && READ_POST.test(path.split("?")[0]!));
}

/** Retry-After → 毫秒（支援秒數與日期兩種寫法；沒有或看不懂回 null）。 */
export function retryAfterMs(h: Headers | null | undefined, now = Date.now()): number | null {
  const v = h?.get("retry-after")?.trim();
  if (!v) return null;
  if (/^\d{1,6}$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

/** 站著等最多多久；超過的改成「記下時間、先不要再問」。 */
const WAIT_MAX_MS = 3000;
const PAUSE_MAX_MS = 120_000;
const TRIES = 3;
/** 失敗得很慢（逾時）就不再重問：再等一次使用者會等太久。 */
const SLOW_MS = 1500;

const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, "").split("?")[0]!;
const authOf = (init?: RequestInit): string => {
  const h = init?.headers;
  const v = !h ? "" : h instanceof Headers ? (h.get("authorization") ?? "") : Array.isArray(h) ? (h.find(([k]) => k!.toLowerCase() === "authorization")?.[1] ?? "") : ((h as Record<string, string>).authorization ?? "");
  return v.slice(-32); // 只拿尾巴當記號，不留完整憑證
};

export function createCentralFetch(getInner: () => Fetch): Fetch & { reset(): void } {
  /** 記號 → 幾點以前不要再問（只放時間，不放 Promise）。 */
  const pausedUntil = new Map<string, { until: number; status: number }>();
  const pause = (key: string, status: number, ms: number) => {
    pausedUntil.set(key, { until: Date.now() + Math.min(ms, PAUSE_MAX_MS), status });
    if (pausedUntil.size > 2000) pausedUntil.delete(pausedUntil.keys().next().value!);
  };

  const ask: Fetch = async (input, init) => {
    const method = init?.method ?? "GET";
    const inner = getInner();
    if (!isReadCall(method, input)) return inner(input, init);
    const key = `${method} ${pathOf(input)} ${authOf(init)}`;
    const p = pausedUntil.get(key);
    if (p) {
      const left = p.until - Date.now();
      if (left > 0) return Response.json({ error: { code: p.status === 429 ? "rate_limited" : "temporarily_unavailable" } }, { status: p.status, headers: { "retry-after": String(Math.ceil(left / 1000)) } });
      pausedUntil.delete(key);
    }
    for (let i = 1; ; i++) {
      const t0 = Date.now();
      let res: Response | null = null;
      let err: unknown;
      try {
        res = await inner(input, init);
      } catch (e) {
        err = e;
      }
      if (res && !isUnknown(res.status)) return res;
      const asked = retryAfterMs(res?.headers);
      const wait = asked ?? (res?.status === 429 ? 60_000 : i === 1 ? 150 : 500);
      const again = i < TRIES && wait <= WAIT_MAX_MS && Date.now() - t0 <= SLOW_MS && !init?.signal?.aborted;
      if (!again) {
        // 對方說了幾秒後再來：時間到之前，同一位會員的同一個網址不再送出。
        if (asked !== null || res?.status === 429) pause(key, res!.status, wait);
        if (res) return res;
        throw err;
      }
      void res?.body?.cancel().catch(() => undefined); // 不等它：內容被複製過（clone）的回應，cancel 會一直等到另一份也讀完
      await new Promise((r) => setTimeout(r, wait));
      if (init?.signal?.aborted) throw init.signal.reason ?? new Error("aborted");
    }
  };
  return Object.assign(ask, { reset: () => pausedUntil.clear() });
}
