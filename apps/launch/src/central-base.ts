/** 中央會員串接：基礎連線（網址、App 代號、對中央的請求、背景工作、呼叫計時、短時效記憶體快取）（杜杜龍 2026-12-04 從 central.ts 拆出；其他程式照舊從 central.ts 匯入即可，central.ts 會全部轉出）。 */
export const CENTRAL = "https://id.hglobal1985.com";
export const APP_ID = "learn";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
let inner: Fetch = (input, init) => fetch(input, init);
/** 內容只是「查詢」的 POST（查名單、問資格、換服務憑證）：重問一次不會多做事。 */
const READ_POST = /\/(lookup|check-batch|resolve-code|service\/token)(\?|$)/;
/**
 * 對中央的請求。會員中心偶爾會有一瞬間回 5xx（不到 10 毫秒就回錯，下一個請求又正常；2026-12-22～23 每天約二、三十次），
 * 以前一次失敗就當成「查不到」：超級管理員因此被當成一般會員，跳出「需要課程管理權限」（杜杜龍 2026-12-23 回報）。
 * 所以「只是查詢」的請求很快就失敗時，等一下自動再問一次；會改資料的請求不重送。
 */
export const centralFetch: Fetch = async (input, init) => {
  const method = init?.method ?? "GET";
  const again = method === "GET" || (method === "POST" && READ_POST.test(input));
  const t0 = Date.now();
  try {
    const res = await inner(input, init);
    if (res.status < 500 || !again || Date.now() - t0 > 1500) return res;
    await res.body?.cancel().catch(() => undefined);
  } catch (e) {
    if (!again || Date.now() - t0 > 1500) throw e;
  }
  await new Promise((r) => setTimeout(r, 150));
  return inner(input, init);
};
/** 替換對中央的網路請求（測試用；請用 central.ts 的 setCentralFetch，它會一起清快取）。 */
export function setFetch(f: Fetch): void {
  inner = f;
}

/** 背景工作執行器（handleApi 每個請求設定為該請求的 waitUntil；沒有時照舊等完成）。 */
export let background: ((p: Promise<unknown>) => void) | null = null;
export function setBackground(fn: ((p: Promise<unknown>) => void) | null): void {
  background = fn;
}

/** 向中央每次呼叫花的時間（依會員 Token 分開記，handleApi 回應時取出寫進 Server-Timing，方便在瀏覽器 Network → Timing 看哪個慢）。 */
const callLog = new Map<string, { path: string; ms: number }[]>();
export function logCall(token: string, path: string, ms: number): void {
  const list = callLog.get(token) ?? [];
  if (list.length < 12) list.push({ path: path.split("?")[0], ms });
  callLog.set(token, list);
  if (callLog.size > 500) callLog.delete(callLog.keys().next().value!);
}
export function takeCentralTimings(token: string | undefined): string {
  if (!token) return "";
  const list = callLog.get(token);
  callLog.delete(token);
  return (list ?? []).map((c, i) => `central${i};desc="${c.path.replace(/[^\w/.-]/g, "")}";dur=${c.ms}`).join(", ");
}

/** 短時效記憶體快取（只在單一 Worker 執行個體內，不落地）。 */
export const memo = new Map<string, { value: unknown; until: number }>();
const inflight = new Map<string, Promise<unknown>>();
/**
 * 查詢結果短暫放記憶體；同一時間同樣的查詢只送一次；查不到（undefined）不快取。
 * staleMs＞0＝「先給舊的、背景更新」（杜杜龍 2026-11-20）：過期後在 staleMs 內，這次先立刻回舊資料、背景去問中央換新的；
 * 超過 staleMs 才會站著等。權限相關（職務、資格）舊資料最長可用 5 分鐘（ttl＋staleMs）。
 */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, staleMs = 0): Promise<T> {
  const hit = memo.get(key);
  const now = Date.now();
  if (hit && hit.until > now) return hit.value as T;
  const run = async () => {
    const value = await load();
    if (value !== undefined) {
      memo.set(key, { value, until: Date.now() + ttlMs });
      if (memo.size > 2000) memo.delete(memo.keys().next().value!);
    }
    return value;
  };
  const start = (): Promise<unknown> => {
    const running = inflight.get(key);
    // 同一時間同一份資料只問一次（同一個人一開頁面會同時送好幾個請求）。
    // 但「別的請求」先開始的查詢，如果那個請求被瀏覽器取消（例如使用者切換頁面），它的連線會被一起中斷；
    // 等它的請求就會收到錯誤（2026-11-20 正式站 /courses、/ui-config 因此偶爾回 500）。所以等別人的失敗時，自己再問一次。
    if (running) return running.catch(() => run());
    const p = run();
    inflight.set(key, p);
    p.then(() => inflight.delete(key), () => inflight.delete(key));
    return p;
  };
  if (hit && staleMs > 0 && hit.until + staleMs > now && background) {
    const job = start().catch(() => undefined);
    try {
      background(job);
    } catch {
      /* 沒有可用的背景執行環境：照樣會在背景跑完 */
    }
    return hit.value as T;
  }
  return (await start()) as T;
}

export async function callCentral(token: string, path: string, init: RequestInit = {}): Promise<Response | null> {
  const t0 = Date.now();
  try {
    return await centralFetch(`${CENTRAL}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  } finally {
    logCall(token, path, Date.now() - t0);
  }
}
