/**
 * 繁星捕手（自家的下載服務）：請它把微信視頻號的影片做成 MP4，做好再抓回來。
 * 金鑰等於頻道擁有者本人，這裡只用「下載」；錯誤訊息、紀錄、給畫面的資料裡都不可以出現金鑰。
 */
import type { FileOrigin } from "../../shared.ts";
import type { Env } from "../../kernel/env.ts";
import { net } from "../../kernel/net.ts";

const HOME = "https://download.starry.phd";
/** 最多等它做多久：後面還要下載，加起來不可以超過一件工作的時間。 */
const WAIT_MS = 480_000;
export const auth = (env: Env): Record<string, string> => ({ authorization: `Bearer ${env.CATCHER_API_KEY ?? ""}` });
/** 測試換掉，不用真的等。 */
export const clock = { sleep: (ms: number): Promise<unknown> => new Promise((r) => setTimeout(r, ms)) };

/**
 * full＝排隊滿了（晚點再來，不算失敗）；blocked＝影片網站暫時擋住它（要休息久一點，一直敲只會更慢解除）；
 * down＝它自己忙、連不上（可以再試）；video＝這支影片拿不到（再試也一樣）。
 */
export class CatchError extends Error {
  readonly why: "full" | "blocked" | "down" | "video";
  constructor(why: CatchError["why"], message: string) {
    super(message);
    this.why = why;
  }
}
type Reply = { id?: string; status?: string; message?: string; error?: string; code?: string };
async function call(env: Env, path: string, body?: unknown): Promise<{ status: number; data: Reply }> {
  try {
    const r = await net.fetch(HOME + path, { method: body ? "POST" : "GET", headers: { ...auth(env), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60_000) });
    return { status: r.status, data: (await r.json().catch(() => ({}))) as Reply };
  } catch {
    throw new CatchError("down", "下載服務連不上，等一下再試");
  }
}
/** 請它做一支影片（audio＝只要聲音），等到做好；回下載網址（下載時要帶 auth）。 */
export async function catchVideo(env: Env, url: string, kind: "video" | "audio" = "video"): Promise<string> {
  const start = Date.now();
  const { status, data } = await call(env, "/api/jobs", { url, kind });
  const said = (d: Reply): string => String(d.error || d.message || "").slice(0, 100);
  const blocked = (d: Reply): void => {
    if (d.code === "BLOCKED") throw new CatchError("blocked", "影片網站暫時擋住了下載");
  };
  blocked(data);
  if (status === 429) throw new CatchError("full", "下載的人太多，排隊中");
  if (status >= 400 || !data.id || !/^[\w-]+$/.test(data.id)) throw new CatchError(status >= 500 || status < 400 ? "down" : "video", status === 401 || status === 403 ? "下載服務的鑰匙沒有設定好" : `這支影片下載不了${said(data) && `：${said(data)}`}`);
  let [job, miss] = [data, 0];
  while (job.status !== "finished") {
    blocked(job);
    if (job.status === "error") throw new CatchError("video", `這支影片下載不了${said(job) && `：${said(job)}`}`);
    if (job.status === "cancelled") throw new CatchError("down", "下載被取消了");
    if (Date.now() - start > WAIT_MS) {
      await call(env, `/api/jobs/${data.id}/cancel`, {}).catch(() => undefined);
      throw new CatchError("video", "超過 8 分鐘還沒做好這支影片");
    }
    await clock.sleep(2000);
    const next = await call(env, `/api/jobs/${data.id}`).catch(() => null);
    // 偶爾一次連不上不算，連續五次才放棄。
    if (next && next.status < 400) [job, miss] = [next.data, 0];
    else if (++miss >= 5) throw new CatchError("down", "查不到下載的進度");
  }
  return `${HOME}/api/jobs/${data.id}/file`;
}

const words = (v: unknown, max: number): string => (typeof v === "string" || typeof v === "number" ? [...String(v).trim()].slice(0, max).join("") : "");
type Info = { title?: unknown; thumbnail?: unknown; caption?: unknown; channel?: unknown; published_at?: unknown; fields?: unknown; youtube?: { tags?: unknown } };
/** 它讀到的原始資料 → 檔案「資訊」要放的。只收標成一般資料的欄位；頭像網址、畫質版本這些技術資料不收。 */
export function originOf(url: string, b: Info): { origin: FileOrigin; tags: string[] } | null {
  const caption = words(b.caption, 5000);
  const at = Date.parse(words(b.published_at, 40));
  const found = Array.isArray(b.youtube?.tags) ? b.youtube.tags : [...caption.matchAll(/[#＃]([^\s#＃]+)/g)].map((m) => m[1]);
  const tags = [...new Set(found.map((t) => words(t, 40).normalize("NFKC").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean))].slice(0, 10);
  const [counts, extra]: [string, string][][] = [[], []];
  let author = words(b.channel, 80);
  for (const f of (Array.isArray(b.fields) ? b.fields : []) as { basic?: unknown; key?: unknown; label?: unknown; value?: unknown }[]) {
    const [key, label, value] = [words(f?.key, 80), words(f?.label, 12), words(f?.value, 200)];
    if (f?.basic !== true || !label || !value || /createtime|mediaType/i.test(key)) continue;
    if (/authorInfo\.nickname/i.test(key)) author ||= value;
    else if (/count/i.test(key)) counts!.push([label, value.replace("万", "萬").replace("亿", "億")]);
    else extra!.push([label, value]);
  }
  if (!caption && !author && Number.isNaN(at)) return null;
  return {
    tags,
    origin: {
      url, ...(caption ? { caption } : {}), ...(author ? { author } : {}), ...(Number.isNaN(at) ? {} : { at: new Date(at).toISOString() }),
      ...(counts!.length ? { counts: counts!.slice(0, 8) } : {}), ...(extra!.length ? { extra: extra!.slice(0, 12) } : {}),
    },
  };
}
/** 標題、封面圖、原始資料；拿不到回空的，不影響下載。 */
export async function catchInfo(env: Env, url: string): Promise<{ title: string; pic: string; more: ReturnType<typeof originOf> }> {
  const { status, data } = await call(env, "/api/info", { url }).catch(() => ({ status: 0, data: {} }));
  const b = (status === 200 ? data : {}) as Info;
  return { title: words(b.caption, 5000) || words(b.title, 5000), pic: typeof b.thumbnail === "string" ? b.thumbnail : "", more: originOf(url, b) };
}
