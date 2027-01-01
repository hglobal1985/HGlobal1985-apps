/**
 * 和 Video Download API 說話的只有這裡：參數怎麼送、怎麼問進度、對方說不行是誰的問題。
 * 每要一次就是一筆新的工作、可能再扣一次錢，所以要過就一直問進度，不可以重要。
 */
import type { YtWay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { net } from "../../kernel/net.ts";
import { clock } from "../locker/catcher.ts";
import { NO_KEY, NO_MONEY, rest } from "./yt-ways.ts";

export const HOST = "https://p.savenow.to";
export const V2 = "/api/v2/download";
/** 要下載網址最多等多久（長影片要準備比較久）、每幾秒問一次。 */
const ASK_MS = 360_000;
const ASK_EVERY = 3000;
const BROWSER: Record<string, string> = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "*/*" };

/** video 這支影片拿不到、service 對方有問題、key 金鑰要人處理、money 要儲值、full 次數用完或正在休息（不算誰的錯）。 */
export type Why = "video" | "service" | "key" | "money" | "full";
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
/** 金鑰放最後面，空白的參數不送。 */
export function askUrl(b: Base, path: string, q: Record<string, string | number>): string {
  const p = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === "" ? [] : [[k, String(v)]])));
  p.set("apikey", b.env.VDA_API_KEY ?? "");
  return `${HOST}${path}?${p}`;
}
/** 超過時間限制的影片扣好幾倍的錢：次數也照倍數算，上限才準。 */
export const timesOf = (d: Reply): number => Math.max(1, Math.ceil(Number(d.extended_duration?.multiplier) || 1));
export type Reply = {
  id?: string; title?: string; success?: unknown; status?: string; progress?: number; download_url?: string | null; progress_url?: string; text?: string; message?: string;
  error_code?: string; failure_category?: string; retry_after_seconds?: number; confirm_email_url?: string; extended_duration?: { multiplier?: number };
};
/** 網址裡有金鑰（對方規定只能放在網址）：連不上的錯誤訊息一律自己寫，不可以把網址帶出去。 */
export async function call(url: string, ms: number): Promise<{ status: number; data: Reply }> {
  try {
    const r = await net.fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    return { status: r.status, data: ((await r.json().catch(() => null)) as Reply | null) ?? {} };
  } catch {
    throw new WayFail("service", "連不上這款服務");
  }
}
/** 對方說不行：分清楚是誰的問題。沒拿到都不扣錢。 */
export async function refused(b: Base, way: YtWay, status: number, d: Reply): Promise<WayFail> {
  if (d.error_code === "insufficient_balance") return new WayFail("money", d.confirm_email_url ? `${NO_MONEY}（信箱還沒確認，確認了有 25 次免費）` : NO_MONEY);
  if (status === 401 || status === 403) return new WayFail("key", `${NO_KEY}（${status}）`);
  if (d.error_code === "service_outage") {
    await rest(b, way, Math.min(3600, Math.max(300, Number(d.retry_after_seconds) || 0)), "YouTube 暫時擋住了這款服務");
    return new WayFail("full", "YouTube 暫時擋住了這款服務");
  }
  if (d.failure_category === "duration_limit") return new WayFail("video", "這支影片比設定的最長時間還長，不拿");
  if (d.failure_category === "quality_unavailable" || d.failure_category === "format_unavailable") return new WayFail("video", "這支影片沒有這種畫質");
  if (d.failure_category === "live_stream" || d.failure_category === "live_stream_processing") return new WayFail("video", "直播還沒結束，或 YouTube 還在處理");
  const said = oneLine(String(d.message || d.text || ""), 120);
  return new WayFail(status >= 500 || status === 400 || status === 429 ? "service" : "video", `這支影片沒辦法取得（${[status, said].filter(Boolean).join("：")}）`);
}
/** 自動拿的那一條：照後台的設定要一次，等到有下載網址。 */
export async function ask(b: Base, way: YtWay, video: string, until: number): Promise<Link> {
  const end = Math.min(until, Date.now() + ASK_MS);
  const r = await b.settings("ytAudio");
  const q = { format: r.format, url: `https://www.youtube.com/watch?v=${video}`, wait: r.wait, audio_quality: r.kbps, audio_language: r.lang, allow_extended_duration: r.long ? 1 : "", max_duration: r.maxMin };
  let { status, data } = await call(askUrl(b, V2, q), 60_000);
  if (status !== 200) throw await refused(b, way, status, data);
  const calls = timesOf(data);
  const next = data.progress_url ?? "";
  for (let missed = 0; ; ) {
    if (data.download_url && /^https:\/\//.test(data.download_url)) return { url: data.download_url, calls, headers: BROWSER, tries: 5 };
    if (data.status === "failed" || Number(data.progress) >= 1000) throw await refused(b, way, 200, data);
    if (!next.startsWith(`${HOST}/`)) throw new WayFail("service", "對方沒有給下載網址");
    // 對方可能等一下還是做好、扣了錢：照用掉一次算。
    if (Date.now() >= end) throw new WayFail("video", "等了很久對方還沒把聲音準備好", calls);
    await clock.sleep(ASK_EVERY);
    try {
      ({ status, data } = await call(next, 20_000));
    } catch (e) {
      [status, data] = [0, {}];
      if (missed >= 5) throw e;
    }
    // 問進度偶爾斷一次沒關係，連著六次才算它壞掉。
    missed = status === 200 ? 0 : missed + 1;
    if (missed > 5) throw new WayFail("service", `問不到進度（${status}）`, calls);
    if (status !== 200) data = {};
  }
}
