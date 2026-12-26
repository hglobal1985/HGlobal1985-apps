/**
 * 照片、影片畫面下方印的日期（手機自動加的「臺中市｜2026年11月14日 15:02」）：請 AI 讀出來，當成拍攝日期。
 * 只給它看最下面三成，問題只問日期，省額度；一個檔案只問一次，讀不到就算了。
 */
import type { Base } from "../../kernel/base.ts";
import { ask, jsonIn } from "../ai/ask.ts";
import { imageSize } from "../media/image.ts";
import { makeJpeg, readable } from "../media/thumbs.ts";

const BOTTOM = 0.3;
const WIDE = 1200;
export const STAMP_PROMPT =
  '這是一張照片或影片畫面的「下方」。請找畫面上有沒有拍攝日期的文字（例如手機或相機自動加的浮水印「2026年11月14日 15:02」「2026/11/14 15:02」「2026.11.14」）。有就讀出那個日期，沒有就填 null，不可以猜。只回傳 JSON，不要其他說明：{"date":"YYYY-MM-DD 或 null"}';

const two = (v: string): string => v.padStart(2, "0");
/** 真的有這一天、在 2000～2100 年之間。 */
function realDay(y: string, m: string, d: string): string | null {
  const day = `${y}-${two(m)}-${two(d)}`;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number(y) >= 2000 && Number(y) <= 2100 && t && new Date(t).toISOString().slice(0, 10) === day ? day : null;
}
/** 從回答裡找日期。拍攝一定在存進來以前（時區可能差一天）：比較晚的就是讀錯。 */
export function stampIn(reply: string, savedAt: number): string | null {
  const said = (jsonIn(reply) as { date?: unknown } | null)?.date;
  const all = typeof said === "string" ? `${said} ${reply}` : reply;
  const last = new Date(savedAt + 2 * 86_400_000).toISOString().slice(0, 10);
  for (const m of all.matchAll(/(\d{4})\s*(?:年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日|[/.-](\d{1,2})[/.-](\d{1,2}))/g)) {
    const day = realDay(m[1]!, (m[2] ?? m[4])!, (m[3] ?? m[5])!);
    if (day && day <= last) return day;
  }
  return null;
}
/** 只留最下面三成；裁不了就整張縮小。 */
async function bottomOf(b: Base, data: ArrayBuffer): Promise<ArrayBuffer> {
  const size = imageSize(new Uint8Array(data));
  const input = size && b.env.IMAGES ? await readable(data, WIDE) : null;
  if (!input) return makeJpeg(b.env, data, WIDE);
  const cut = await b.env.IMAGES!.input(input.body).transform({ trim: { top: Math.floor(size!.height * (1 - BOTTOM)) }, width: Math.min(size!.width, WIDE), fit: "scale-down" }).output({ format: "image/jpeg", quality: 85 });
  return cut.response().arrayBuffer();
}
/** 畫面上印的日期；沒有回 null。今天的 AI 額度用完會丟 AiStopped：先留著，明天再問。 */
export async function stampOf(b: Base, data: ArrayBuffer, savedAt: number): Promise<string | null> {
  const bytes = new Uint8Array(await bottomOf(b, data));
  if (!bytes.length || bytes.length > 3 * 1024 * 1024) return null;
  return stampIn(await ask(b, { job: "poster", prompt: STAMP_PROMPT, maxTokens: 60, images: [{ bytes, type: "image/jpeg" }] }), savedAt);
}
