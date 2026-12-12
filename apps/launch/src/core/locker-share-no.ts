/**
 * Line儲存櫃檔案的會員編號分享網址（杜杜龍 2026-12-12）：/TW9475831/2026-k7m4x。
 * - 編號＝檔案存進來那一年（台灣時間）＋「-」＋5 個亂碼；每位會員裡不重複，配好就永久不變（搬資料夾、改名都不變）。
 * - 亂碼只用 17 個不會看錯、聽錯的字：2～9 與 f h k m r t w x y（拿掉 0 O 1 I L Z S B G Q U V C D E P N A J）；大小寫都認，畫面一律小寫。
 *   每人每年 17^5＝1,419,857 種，流水號猜不到。
 * - 舊的流水號網址 /TW9475831/2026a001（share_no，杜杜龍 2026-12-12 早上的版本）照樣打得開，但不再發新的。
 * - 網址裡的會員編號不存資料庫，每次即時問會員中心（locker-code.ts）。
 */
import type { D1Database } from "../d1.ts";

/** 亂碼可用的字（杜杜龍 2026-12-12 確認）。 */
export const SHARE_CODE_CHARS = "23456789fhkmrtwxy";
export const SHARE_CODE_LEN = 5;
/** 新格式：2026-k7m4x。 */
export const SHARE_CODE_RE = new RegExp(`^\\d{4}-[${SHARE_CODE_CHARS}]{${SHARE_CODE_LEN}}$`);
/** 舊的流水號格式：2026a001（只用來打開舊網址）。 */
export const SHARE_NO_RE = /^\d{4}[a-z]{1,3}\d{3}$/;

/** 舊流水號：第 n 號（從 1 開始）→ a001、z999、aa001…（只留給測試與舊資料對照）。 */
export function shareLabel(year: number, n: number): string {
  let k = Math.floor((n - 1) / 999) + 1;
  const num = ((n - 1) % 999) + 1;
  let letters = "";
  while (k > 0) {
    k--;
    letters = String.fromCharCode(97 + (k % 26)) + letters;
    k = Math.floor(k / 26);
  }
  return `${year}${letters}${String(num).padStart(3, "0")}`;
}
/** 存進來的時間 → 台灣時間的年份。 */
export const twYear = (createdAt: string): number => new Date((Date.parse(createdAt) || Date.now()) + 8 * 3600_000).getUTCFullYear();
/** 一組新的亂碼編號（2026-k7m4x）。 */
export function newShareCode(year: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SHARE_CODE_LEN * 2));
  let s = "";
  for (const b of bytes) {
    if (b >= 255 - (256 % SHARE_CODE_CHARS.length)) continue; // 去掉偏差，每個字機率一樣
    s += SHARE_CODE_CHARS[b % SHARE_CODE_CHARS.length];
    if (s.length === SHARE_CODE_LEN) break;
  }
  return s.length === SHARE_CODE_LEN ? `${year}-${s}` : newShareCode(year);
}
/** 網址最後一段整理成資料庫裡的寫法（大小寫都認）；不是檔案編號回 null。 */
export function normalizeShareKey(raw: string): { col: "share_code" | "share_no"; value: string } | null {
  const v = raw.trim().toLowerCase();
  if (SHARE_CODE_RE.test(v)) return { col: "share_code", value: v };
  if (SHARE_NO_RE.test(v)) return { col: "share_no", value: v };
  return null;
}

/** 幫這位會員還沒有亂碼編號的檔案配號。同時有兩個請求在配號、撞號時整批放棄，下次再補。 */
export async function ensureShareNos(db: D1Database, owner: string): Promise<void> {
  const { results } = await db.prepare("SELECT id, created_at FROM locker_items WHERE owner_sub = ? AND share_code IS NULL ORDER BY created_at, rowid LIMIT 2000").bind(owner).all<{ id: string; created_at: string }>();
  if (!results.length) return;
  const used = new Set((await db.prepare("SELECT share_code AS c FROM locker_items WHERE owner_sub = ? AND share_code IS NOT NULL").bind(owner).all<{ c: string }>()).results.map((r) => r.c));
  const upd = db.prepare("UPDATE locker_items SET share_code = ? WHERE id = ? AND share_code IS NULL");
  const stmts = results.map((r) => {
    let code = newShareCode(twYear(r.created_at));
    while (used.has(code)) code = newShareCode(twYear(r.created_at));
    used.add(code);
    return upd.bind(code, r.id);
  });
  for (let i = 0; i < stmts.length; i += 400) await db.batch(stmts.slice(i, i + 400)).catch(() => undefined);
}
