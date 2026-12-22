/**
 * 短影音分享短網址 /reel/代碼（杜杜龍 2026-12-22，規則見 docs/rules/reels-home.md「分享短網址」）。
 * 代碼＝「哪一堂教材＋從第幾秒開始」：同一堂、同一段永遠同一個代碼（第一次分享時才產生，永久不變）。
 * 字元只用小寫英文＋數字，去掉容易看錯的 0 o 1 l i；3 個字起跳，連續撞號就自動改用 4 個字、5 個字…（不必防猜）。
 */
import type { D1Database } from "../d1.ts";

export const REEL_CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export const REEL_CODE_MIN = 3;
const TRIES_PER_LEN = 6;

export const isReelCode = (s: string): boolean => new RegExp(`^[${REEL_CODE_CHARS}]{${REEL_CODE_MIN},12}$`).test(s);

function randomCode(len: number, rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < len; i++) s += REEL_CODE_CHARS[Math.floor(rand() * REEL_CODE_CHARS.length)];
  return s;
}

/** 取得（沒有就產生）這一堂＋這個開始秒數的代碼。 */
export async function reelCodeFor(db: D1Database, lessonId: string, start: number, rand?: () => number): Promise<string> {
  const sec = Math.max(0, Math.floor(start));
  const find = () => db.prepare("SELECT code FROM reel_codes WHERE lesson_id = ? AND start = ?").bind(lessonId, sec).first<{ code: string }>();
  const old = await find();
  if (old) return old.code;
  for (let len = REEL_CODE_MIN; len <= 12; len++) {
    for (let i = 0; i < TRIES_PER_LEN; i++) {
      const code = randomCode(len, rand);
      const r = await db.prepare("INSERT OR IGNORE INTO reel_codes (code, lesson_id, start) VALUES (?, ?, ?)").bind(code, lessonId, sec).run();
      if (r.meta?.changes) return code;
      const again = await find(); // 同時有人替同一段產生了代碼
      if (again) return again.code;
    }
  }
  throw new Error("reel_code_exhausted");
}

/** 代碼 → 教材與開始秒數；找不到回 null。 */
export async function reelByCode(db: D1Database, code: string): Promise<{ id: string; at: number } | null> {
  if (!isReelCode(code)) return null;
  const r = await db.prepare("SELECT lesson_id AS id, start AS at FROM reel_codes WHERE code = ?").bind(code).first<{ id: string; at: number }>();
  return r ?? null;
}
