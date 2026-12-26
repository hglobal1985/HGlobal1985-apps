/**
 * 短影音播哪一段，和分享網址後面的「秒數-密碼」（/reel/122/5/3?at=2083-k7f）。
 * - YouTube：每個人、每次都換一段（freshClip）。自己主機的：每天固定同一段（dayClip），重新整理也湊不出整支。
 * - 今天那一段人人看得到，不用密碼：舊網址沒寫密碼的就播它。
 * - 分享出去的是別的秒數時，後面三個字由「哪支影片＋第幾秒＋伺服器的鑰匙」算出來，不存資料庫；改秒數或換影片，密碼就不對。
 * - 同一個網路 10 分鐘猜錯 20 次就停 10 分鐘，這時對的也不給（不然還是能繼續猜）；當天那一段照常。
 * 分享出去的舊網址都靠這裡的算法，字母表、算法、鑰匙一個都不可以改。
 */
import { seeded, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Env } from "../../kernel/env.ts";
import { hmac } from "../../kernel/http.ts";
import { missed, triedOut } from "../../kernel/tries.ts";
import type { Lesson } from "../catalog/types.ts";

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"; // 沒有容易看錯的 i、l、o、0、1
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LENGTH = 3;
/** 簽名用的鑰匙（分享密碼、播放憑據共用）；沒設定是空字串。 */
export const secretOf = (env: Env): string => env.MEDIA_URL_SECRET || (env.DEV === "1" ? "dev" : "");

/** 一段文字 → 一個數字（每天那一段從哪裡開始用的）。 */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export async function passOf(env: Env, lesson: string, start: number): Promise<string> {
  const secret = secretOf(env);
  if (!secret) return "";
  const sig = (await hmac(secret, `reel|${lesson}|${start}`, "base64")).replace(/\+/g, "-").replace(/\//g, "_");
  let n = 0;
  for (const ch of sig.slice(0, 7)) n = n * 64 + B64.indexOf(ch);
  let out = "";
  for (let i = 0; i < LENGTH; i++) {
    out += LETTERS[n % LETTERS.length];
    n = Math.floor(n / LETTERS.length);
  }
  return out;
}
/** 放在分享網址後面的那一段字。 */
export async function atOf(env: Env, lesson: string, start: number): Promise<string> {
  const p = await passOf(env, lesson, start);
  return p ? `${start}-${p}` : String(start);
}
export function readAt(at: string | null | undefined): { start: number; pass: string | null } | null {
  const m = /^(\d{1,6})(?:-([a-z0-9]{0,12}))?$/i.exec(typeof at === "string" ? at.trim() : "");
  return m ? { start: Number(m[1]), pass: m[2]?.toLowerCase() || null } : null;
}

type Span = Pick<Lesson, "id" | "start" | "end" | "minutes"> & { media: Pick<NonNullable<Lesson["media"]>, "seconds"> | null };
/** 這筆教材從第幾秒到第幾秒；hi＝null 是不知道多長。 */
export function spanOf(l: Span): { lo: number; hi: number | null } {
  const lo = Math.max(0, Math.floor(l.start ?? 0));
  const long = l.media?.seconds ?? 0;
  const hi = l.end ?? (long > lo ? long : l.minutes > 0 ? lo + l.minutes * 60 : null);
  return { lo, hi: hi !== null && hi > lo ? Math.floor(hi) : null };
}
/** 從 start 開始的那一段；影片比一段短就到影片結尾。 */
export const clipFrom = (l: Span, start: number, len: number): { start: number; end: number } => ({ start, end: Math.min(spanOf(l).hi ?? Infinity, start + len) });
/** 今天大家看到的那一段。不知道多長的影片只在前五分鐘裡挑，不然會超過結尾。 */
export function dayClip(l: Span, len: number, ms: number): { start: number; end: number } {
  const { lo, hi } = spanOf(l);
  const room = Math.max(0, (hi ?? lo + len + 300) - lo - len);
  const r = seeded(hashOf(`${twDay(ms)}|${l.id}`))();
  return clipFrom(l, lo + Math.floor(room * Math.min(0.999, r)), len);
}
/**
 * 這一次播哪一段：每個人、每次滑到都不一樣，才有新鮮感（杜杜龍 2026-12-27）。r＝0～1 的亂數。夠長的影片跳過開頭 40 秒，從中間挑。
 * 放在自己主機的不用這個，照舊每天一段（dayClip）：不然一直重新整理，就能把整支影片拼起來看完。YouTube 上本來就看得到整支。
 */
export function freshClip(l: Span, len: number, r: number): { start: number; end: number } {
  const { lo, hi } = spanOf(l);
  const room = Math.max(0, (hi ?? lo + len + 300) - lo - len);
  const skip = room >= 120 ? 40 : 0;
  return clipFrom(l, lo + skip + Math.floor((room - skip) * Math.min(0.999, r)), len);
}
/**
 * YouTube 開頭的那一段（第 5～34 秒開始）：剛打開的第一支、滑到了卻還沒準備好的才用。
 * 真的 iPad 量的（2026-12-27）：從開頭播，YouTube 0.9 秒就給；從中間播要先等它確認，2.4 秒，剛開好的播放器 4.5 秒。
 * 教材不是從影片開頭開始的就沒有。
 */
export function quickClip(l: Span, len: number, r: number): { start: number; end: number } | null {
  const { lo, hi } = spanOf(l);
  if (lo > 10) return null;
  const room = Math.max(0, (hi ?? lo + len + 300) - lo - len);
  const skip = Math.min(5, room);
  return clipFrom(l, lo + skip + Math.floor(Math.min(29, room - skip) * Math.min(0.999, r)), len);
}

/** none＝沒寫密碼，或分享之後教材的起訖改過、那一秒已經不在裡面；bad＝密碼不對；wait＝猜錯太多次，暫停中。 */
export type AtAnswer = { ok: true; start: number } | { ok: false; why: "none" | "bad" | "wait" };
export async function checkAt(c: Ctx, l: Span, at: string | null, len: number): Promise<AtAnswer> {
  const p = readAt(at);
  if (!p) return { ok: false, why: "none" };
  if (p.start === dayClip(l, len, c.ms).start) return { ok: true, start: p.start };
  if (!p.pass) return { ok: false, why: "none" };
  if (await triedOut(c)) return { ok: false, why: "wait" };
  const want = await passOf(c.env, l.id, p.start);
  if (!want || p.pass !== want) return { ok: false, why: (await missed(c)) ? "wait" : "bad" };
  const { lo, hi } = spanOf(l);
  return p.start < lo || (hi !== null && p.start >= hi) ? { ok: false, why: "none" } : { ok: true, start: p.start };
}
