import type { FileOrigin } from "../contract/locker.ts";
import type { Env } from "../d1.ts";

/**
 * 繁星捕手（杜杜龍 2026-12-22 提供的自家下載服務）：POST /api/jobs { url, kind } → 每 2 秒查一次進度 → GET /api/jobs/{id}/file（15 分鐘內可下載）。
 * 用在兩個地方：YouTube 取得聲音（locker-transcribe.ts）、雲頻道的視頻號連結下載成影片（locker-grab.ts）。
 * 金鑰只讀 env.CATCHER_API_KEY，等於頻道擁有者本人：這裡**只用下載**，不碰上傳 YouTube 的功能；錯誤訊息、紀錄、給瀏覽器的資料裡都不可以出現金鑰。
 */
export const CATCHER = "https://download.starry.phd";
export const catcherAuth = (env: Env): Record<string, string> => ({ authorization: `Bearer ${env.CATCHER_API_KEY ?? ""}` });
/** 最多等它做多久：加上後面的下載不可以超過背景工作的 15 分鐘。 */
const WAIT_MS = 480_000;
const BLOCKED = "影片網站暫時擋住了繁星捕手的連線";
/** full＝排隊滿了（不算失敗，晚點再來）；blocked＝影片網站暫時擋住繁星捕手的連線（對方回 code BLOCKED；不是這支影片的問題，要休息久一點，一直敲只會更慢解除）；auth＝金鑰問題；video＝這支影片拿不到；service＝服務暫時有問題。 */
export type CatcherFail = "full" | "blocked" | "auth" | "video" | "service";
export type CatcherResult = { ok: true; link: string; status: number; raw: string } | { ok: false; kind: CatcherFail; message: string; status: number; raw: string };
export type CatcherTools = { fetch: typeof fetch; sleep: (ms: number) => Promise<unknown>; onProgress?: (pct: number) => Promise<void> };

/** 請它做一個檔案，等到做好；回傳下載網址（下載時要帶 catcherAuth）。 */
export async function catcherJob(env: Env, o: { url: string; kind: "audio" | "video" }, t: CatcherTools): Promise<CatcherResult> {
  const what = o.kind === "audio" ? "聲音" : "影片";
  if (!env.CATCHER_API_KEY) return { ok: false, kind: "auth", message: "還沒設定繁星捕手的金鑰（Cloudflare 後台的機密 CATCHER_API_KEY）", status: 0, raw: "" };
  type Job = { id?: string; status?: string; progress?: number; message?: string; error?: string; code?: string };
  let status = 0;
  let raw = "";
  const call = async (path: string, body?: unknown): Promise<Job> => {
    const r = await t.fetch(CATCHER + path, { method: body ? "POST" : "GET", headers: { ...catcherAuth(env), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60_000) });
    status = r.status;
    raw = (await r.text()).slice(0, 2000);
    try {
      return JSON.parse(raw) as Job;
    } catch {
      return {};
    }
  };
  const bad = (kind: CatcherFail, message: string): CatcherResult => ({ ok: false, kind, message, status, raw: raw.slice(0, 600) });
  try {
    const t0 = Date.now();
    let job = await call("/api/jobs", { url: o.url, kind: o.kind });
    if (status === 429) return bad("full", "繁星捕手的排隊滿了，等一下再試");
    if (status === 401 || status === 403) return bad("auth", `繁星捕手的金鑰無效（${status}）`);
    if (job.code === "BLOCKED") return bad("blocked", BLOCKED);
    if (status >= 400 || typeof job.id !== "string" || !/^[\w-]+$/.test(job.id)) return bad(status >= 500 || status < 400 ? "service" : "video", `繁星捕手沒辦法取得這支影片（${status}：${String(job.error ?? raw).slice(0, 120)}）`);
    const id = job.id;
    let miss = 0;
    while (job.status !== "finished") {
      if (job.code === "BLOCKED") return bad("blocked", BLOCKED);
      if (job.status === "error" || job.status === "cancelled") return bad(job.status === "error" ? "video" : "service", `繁星捕手沒辦法取得這支影片（${String(job.error || job.message || "工作被取消").slice(0, 120)}）`);
      if (Date.now() - t0 > WAIT_MS) {
        await call(`/api/jobs/${id}/cancel`, {}).catch(() => undefined);
        return bad("video", `繁星捕手超過 8 分鐘還沒做好這支影片的${what}`);
      }
      await t.sleep(2000);
      const next = await call(`/api/jobs/${id}`).catch(() => null);
      // 偶爾一次連不上不算，連續 5 次才放棄
      if (!next || status >= 400) {
        if (++miss >= 5) return bad("service", `查不到繁星捕手的進度（${status}）`);
        continue;
      }
      miss = 0;
      job = next;
      await t.onProgress?.(Math.min(99, Math.max(0, Number(job.progress) || 0)));
    }
    return { ok: true, link: `${CATCHER}/api/jobs/${id}/file`, status, raw: raw.slice(0, 600) };
  } catch (e) {
    return bad("service", `連不上繁星捕手或逾時（${String((e as Error)?.message ?? e).slice(0, 60)}）`);
  }
}

type Info = { title?: unknown; thumbnail?: unknown; caption?: unknown; channel?: unknown; published_at?: unknown; fields?: unknown; youtube?: { tags?: unknown } };
const strOf = (v: unknown, max: number): string => (typeof v === "string" || typeof v === "number" ? [...String(v).trim()].slice(0, max).join("") : "");

/**
 * 繁星捕手讀到的原始資料 → 存進檔案的「資訊」（杜杜龍 2026-12-22）。
 * 只收對方標成一般資料（basic）的欄位；技術資料（頭像網址、縮放版本、場景碼、畫質版本…）一律不收。「內容類型」和資訊頁的「類型」重複，也不收。
 */
export function originOf(url: string, b: Info): FileOrigin | null {
  const caption = strOf(b.caption, 5000);
  const at = Date.parse(strOf(b.published_at, 40));
  const tags = [...new Set((Array.isArray(b.youtube?.tags) ? b.youtube.tags : [...caption.matchAll(/[#＃]([^\s#＃]+)/g)].map((m) => m[1])).map((t) => strOf(t, 40).replace(/^[#＃]/, "")).filter(Boolean))].slice(0, 30);
  const counts: [string, string][] = [];
  const extra: [string, string][] = [];
  let author = strOf(b.channel, 80);
  for (const f of (Array.isArray(b.fields) ? b.fields : []) as { basic?: unknown; key?: unknown; label?: unknown; value?: unknown }[]) {
    const [key, label, value] = [strOf(f?.key, 80), strOf(f?.label, 12), strOf(f?.value, 200)];
    if (f?.basic !== true || !label || !value || /createtime|mediaType/i.test(key)) continue;
    if (/authorInfo\.nickname/i.test(key)) author ||= value;
    else if (/count/i.test(key)) counts.push([label, value.replace("万", "萬").replace("亿", "億")]);
    else extra.push([label, value]);
  }
  if (!caption && !author && Number.isNaN(at)) return null;
  return {
    from: "微信視頻號",
    url,
    ...(caption ? { caption } : {}),
    ...(author ? { author } : {}),
    ...(Number.isNaN(at) ? {} : { publishedAt: new Date(at + 8 * 3600_000).toISOString().slice(0, 19).replace("T", " ") }),
    ...(tags.length ? { tags } : {}),
    ...(counts.length ? { counts: counts.slice(0, 8) } : {}),
    ...(extra.length ? { extra: extra.slice(0, 12) } : {}),
  };
}

/** 影片的標題、封面圖網址、原始資料（拿不到回空的，不影響下載）。 */
export async function catcherInfo(env: Env, url: string, f: typeof fetch): Promise<{ title: string; thumbnail: string; origin: FileOrigin | null }> {
  try {
    const r = await f(`${CATCHER}/api/info`, { method: "POST", headers: { ...catcherAuth(env), "content-type": "application/json" }, body: JSON.stringify({ url }), signal: AbortSignal.timeout(60_000) });
    const b = r.ok ? ((await r.json()) as Info) : {};
    const origin = originOf(url, b);
    return { title: origin?.caption || strOf(b.title, 5000), thumbnail: typeof b.thumbnail === "string" ? b.thumbnail : "", origin };
  } catch {
    return { title: "", thumbnail: "", origin: null };
  }
}
