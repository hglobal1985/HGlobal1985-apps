/**
 * 和取 YouTube 聲音的服務（RapidAPI 上的 YouTube Info & Download API）說話的只有這裡：參數怎麼送、怎麼問進度、對方說不行是誰的問題。
 * 開始下載走 RapidAPI（金鑰放標頭、扣點數）；問進度、下載檔案直接連對方的主機，不用金鑰、不扣點數。
 * 每要一次就是一筆新的工作、再扣一次點數，所以要過就一直問進度，不可以重要。
 */
import { VDA_FORMATS, type VdaFormat, type YtWay, keepFrom } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { net } from "../../kernel/net.ts";
import { clock } from "../locker/catcher.ts";
import { DAY_FULL, NO_KEY, NO_PLAN, rest } from "./yt-ways.ts";

const API = "youtube-info-download-api.p.rapidapi.com";
/** 問進度的主機。 */
export const HOST = "https://p.savenow.to";
/** 要下載網址最多等多久（長影片要準備比較久）、每幾秒問一次。 */
const ASK_MS = 360_000;
const ASK_EVERY = 3000;
const BROWSER: Record<string, string> = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "*/*" };

/** video 這支影片拿不到、service 對方有問題、key 金鑰要人處理、plan 還沒訂閱、full 點數用完或正在休息（不算誰的錯）。 */
export type Why = "video" | "service" | "key" | "plan" | "full";
export class WayFail extends Error {
  readonly why: Why;
  readonly calls: number;
  constructor(why: Why, message: string, calls = 0) {
    super(message);
    this.why = why;
    this.calls = calls;
  }
}
export type Link = { url: string; calls: number; headers: Record<string, string>; tries: number };
export const oneLine = (t: string, n: number): string => t.replace(/\s+/g, " ").trim().slice(0, n);
/** 開始下載一支；空白的參數不送。 */
export function start(b: Base, q: Record<string, string | number>, ms: number): Promise<Said> {
  const p = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === "" ? [] : [[k, String(v)]])));
  return call(`https://${API}/ajax/download.php?${p}`, ms, { "x-rapidapi-host": API, "x-rapidapi-key": b.env.RAPIDAPI_KEY ?? "" });
}
/** 這一支扣了幾點：對方有寫就照它寫的，沒寫照價目表（超過時間限制的影片要乘倍數）。 */
export const costOf = (r: Said, format: VdaFormat): number => r.units || VDA_FORMATS[format].units * Math.max(1, Math.ceil(Number(r.data.extended_duration?.multiplier) || 1));
/** units＝對方說扣了幾點（0＝沒寫）；reset＝點數再過幾秒恢復（0＝沒寫）。 */
export type Said = { status: number; data: Reply; units: number; reset: number };
export type Reply = {
  id?: string; title?: string; success?: unknown; status?: string; progress?: number; download_url?: string | null; progress_url?: string; text?: string; message?: string;
  error_code?: string; failure_category?: string; retry_after_seconds?: number; extended_duration?: { multiplier?: number };
};
/** 連不上的錯誤訊息一律自己寫，不可以把金鑰帶出去。 */
export async function call(url: string, ms: number, headers: Record<string, string> = {}): Promise<Said> {
  try {
    const r = await net.fetch(url, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(ms) });
    const units = Number(/units?\s*=\s*(\d+)/i.exec(r.headers.get("x-rapidapi-billing") ?? "")?.[1]) || 0;
    const reset = Number(r.headers.get("retry-after") ?? r.headers.get("x-ratelimit-units-reset")) || 0;
    return { status: r.status, data: ((await r.json().catch(() => null)) as Reply | null) ?? {}, units, reset };
  } catch {
    throw new WayFail("service", "連不上這款服務");
  }
}
/** 對方說不行：分清楚是誰的問題。一開始就被拒絕的不扣點數；已經收下才失敗的（calls）照扣掉算。 */
export async function refused(b: Base, way: YtWay, { status, data: d, reset }: Said, calls = 0): Promise<WayFail> {
  const said = oneLine(String(d.message || d.text || ""), 120);
  const full = async (sec: number, why: string): Promise<WayFail> => {
    await rest(b, way, Math.min(86_400, Math.max(300, sec)), why);
    return new WayFail("full", why, calls);
  };
  if (status === 403 && /subscri/i.test(said)) return new WayFail("plan", NO_PLAN);
  if (status === 401 || status === 403) return new WayFail("key", `${NO_KEY}（${status}）`);
  if (status === 429) return /quota|overage/i.test(`${said} ${d.error_code ?? ""}`) ? full(reset || 3600, DAY_FULL) : full(reset || 900, "對方說太頻繁了，休息一下");
  if (d.error_code === "service_outage") return full(Math.min(3600, Number(d.retry_after_seconds) || 0), "YouTube 暫時擋住了這款服務");
  if (d.failure_category === "duration_limit" || /max_duration|duration limit/i.test(said)) return new WayFail("video", "這支影片比設定的最長時間還長，不拿", calls);
  if (d.failure_category === "quality_unavailable" || d.failure_category === "format_unavailable") return new WayFail("video", "這支影片沒有這種畫質", calls);
  if (d.failure_category === "live_stream" || d.failure_category === "live_stream_processing") return new WayFail("video", "直播還沒結束，或 YouTube 還在處理", calls);
  return new WayFail(status >= 500 || /currently not available/i.test(said) ? "service" : "video", `這支影片沒辦法取得（${[status, said].filter(Boolean).join("：")}）`, calls);
}
/** 自動拿的那一條：照後台的設定要一次，等到有下載網址。 */
export async function ask(b: Base, way: YtWay, video: string, until: number): Promise<Link> {
  const end = Math.min(until, Date.now() + ASK_MS);
  const r = await b.settings("ytAudio");
  const format = keepFrom(r.format);
  let said = await start(b, { format, url: `https://www.youtube.com/watch?v=${video}`, audio_quality: format === "mp3" ? r.kbps : "", allow_extended_duration: r.long ? 1 : "", max_duration: r.maxMin }, 60_000);
  if (said.status !== 200 || said.data.success === false) throw await refused(b, way, said);
  const calls = costOf(said, format);
  const next = said.data.progress_url ?? "";
  for (let missed = 0; ; ) {
    const d = said.data;
    if (d.download_url && /^https:\/\//.test(d.download_url)) return { url: d.download_url, calls, headers: BROWSER, tries: 5 };
    if (d.status === "failed" || Number(d.progress) >= 1000) throw await refused(b, way, said, calls);
    if (!next.startsWith(`${HOST}/`)) throw new WayFail("service", "對方沒有給下載網址", calls);
    if (Date.now() >= end) throw new WayFail("video", "等了很久對方還沒把聲音準備好", calls);
    await clock.sleep(ASK_EVERY);
    const now = await call(next, 20_000).catch(() => null);
    // 問進度偶爾斷一次沒關係，連著六次才算它壞掉。
    missed = now?.status === 200 ? 0 : missed + 1;
    if (missed > 5) throw new WayFail("service", `問不到進度（${now?.status ?? "連不上"}）`, calls);
    said = now?.status === 200 ? now : { ...said, data: {} };
  }
}
