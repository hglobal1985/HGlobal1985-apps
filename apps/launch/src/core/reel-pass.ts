/**
 * 短影音分享網址的三位數密碼（杜杜龍 2026-12-23「先做 2」，規則見 docs/rules/reels-home.md「分享網址的密碼」）。
 * 網址：/reel/課程網址/教材編號?at=2083-k7f，2083＝第幾秒、k7f＝密碼（小寫英文＋數字，去掉容易看錯的字）。
 * - 密碼由「哪支影片＋第幾秒＋只有伺服器知道的鑰匙」算出來，不存資料庫；只改秒數或換成別支影片，密碼就不對。
 * - 影片、字幕、預覽圖三個地方用同一組密碼（checkReelAt）。
 * - 同一支影片當天固定同一段（dayClip），隔天再換：不會因為一直重新整理就湊出很多段。當天那一段本來就人人看得到，不必檢查密碼。
 * - 同一個網路 10 分鐘內猜錯 20 次就暫停 10 分鐘（reel_pass_tries）；暫停時對的密碼也一樣擋（不然還是能繼續猜），當天那一段照常。
 * - 沒有密碼的舊網址：照樣打開同一支影片，改播當天那一段。
 */
import { clipRange, parseClipAt } from "../contract.ts";
import type { D1Database, Env } from "../d1.ts";
import { netHash } from "../usage.ts";
import { signText } from "./locker.ts";
import { REEL_CODE_CHARS } from "./reel-codes.ts";
import { seeded } from "./space.ts";

export const REEL_PASS_LEN = 3;
export const PASS_MAX_FAILS = 20;
export const PASS_WINDOW_MS = 600_000;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** 字串雜湊（片段起點用）。 */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 這支影片、這個開始秒數的密碼；伺服器沒有鑰匙（不應該發生）時回空字串，分享網址就不帶密碼。 */
export async function reelPass(env: Env, lessonId: string, start: number): Promise<string> {
  const sig = await signText(env, `reel|${lessonId}|${start}`);
  if (!sig) return "";
  let n = 0;
  for (const ch of sig.slice(0, 7)) n = n * 64 + B64.indexOf(ch);
  let out = "";
  for (let i = 0; i < REEL_PASS_LEN; i++) {
    out += REEL_CODE_CHARS[n % REEL_CODE_CHARS.length];
    n = Math.floor(n / REEL_CODE_CHARS.length);
  }
  return out;
}

export type ClipLesson = { id: string; start_seconds: number | null; end_seconds: number | null; duration_minutes: number };
/** 教材自己的起訖秒數（沒有結束秒數就用長度推算；都不知道＝null）。 */
export const lessonSpan = (l: ClipLesson): { lo: number; hi: number | null } => {
  const lo = l.start_seconds ?? 0;
  return { lo, hi: l.end_seconds ?? (l.duration_minutes > 0 ? lo + l.duration_minutes * 60 : null) };
};
/** 台灣時間的今天。 */
export const taipeiDay = (now = Date.now()): string => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
/** 這支影片今天給大家看的那一段（同一天固定同一段，隔天換）。 */
export function dayClip(l: ClipLesson, len: number, now = Date.now()): { start: number; end: number } {
  const { lo, hi } = lessonSpan(l);
  return clipRange(lo, hi, len, seeded(hashOf(`${taipeiDay(now)}|${l.id}`))());
}

export type ReelAt = { start: number; ok: true } | { ok: false; why: /** 沒帶密碼、秒數不在這支影片裡 */ "none" | /** 密碼不對 */ "bad" | /** 猜錯太多次，暫停中 */ "wait" };
/** 網址上的「秒數-密碼」能不能用。影片、字幕、預覽圖都走這裡。 */
export async function checkReelAt(env: Env, ip: string, l: ClipLesson, at: string | null | undefined, clipSec: number, now = Date.now()): Promise<ReelAt> {
  const p = parseClipAt(at);
  if (!p) return { ok: false, why: "none" };
  if (p.start === dayClip(l, clipSec, now).start) return { ok: true, start: p.start }; // 今天大家都看得到的那一段
  if (!p.pass) return { ok: false, why: "none" };
  const db = env.DB;
  const net = await netHash(ip);
  const row = await db.prepare("SELECT until FROM reel_pass_tries WHERE net = ?").bind(net).first<{ until: number }>();
  if (row && row.until > now) return { ok: false, why: "wait" };
  const want = await reelPass(env, l.id, p.start);
  if (want && p.pass === want) {
    // 分享之後教材的起訖時間改過、這一段已經不在裡面：當作沒有秒數，改播當天那一段。
    const { lo, hi } = lessonSpan(l);
    return p.start < Math.floor(lo) || (hi != null && p.start >= hi) ? { ok: false, why: "none" } : { ok: true, start: p.start };
  }
  return { ok: false, why: (await countFail(db, net, now)) ? "wait" : "bad" };
}

/** 記一次猜錯；回傳有沒有因此被暫停。 */
async function countFail(db: D1Database, net: string, now: number): Promise<boolean> {
  const r = await db
    .prepare(
      `INSERT INTO reel_pass_tries (net, n, at) VALUES (?1, 1, ?2)
       ON CONFLICT(net) DO UPDATE SET n = CASE WHEN at < ?3 THEN 1 ELSE n + 1 END, at = CASE WHEN at < ?3 THEN ?2 ELSE at END
       RETURNING n`,
    )
    .bind(net, now, now - PASS_WINDOW_MS)
    .first<{ n: number }>();
  const lock = (r?.n ?? 0) >= PASS_MAX_FAILS;
  if (lock) await db.prepare("UPDATE reel_pass_tries SET n = 0, at = 0, until = ? WHERE net = ?").bind(now + PASS_WINDOW_MS, net).run();
  else if (r?.n === 1) await db.prepare("DELETE FROM reel_pass_tries WHERE at < ?1 AND until < ?1 AND net <> ?2").bind(now - 86_400_000, net).run();
  return lock;
}
