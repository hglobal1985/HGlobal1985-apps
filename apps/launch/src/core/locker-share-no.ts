/**
 * Line儲存櫃檔案的會員編號分享網址（杜杜龍 2026-12-12）：/TW9475831/2026-k7m。
 * - 編號＝檔案存進來那一年（台灣時間）＋「-」＋亂碼；每位會員裡不重複，配好就永久不變（搬資料夾、改名都不變）。
 * - 亂碼只用 17 個不會看錯、聽錯的字：2～9 與 f h k m r t w x y（拿掉 0 O 1 I L Z S B G Q U V C D E P N A J）；大小寫都認，畫面一律小寫。
 * - 亂碼 3 個字起跳（每人每年 17^3＝4,913 種）；同一年用掉一半（隨機抽很容易撞到）就自動改用 4 個字，依此類推（杜杜龍 2026-12-12 晚上更正）。
 * - 已經發出去的 5 個字網址（同一天稍早的版本）記在 locker_share_alias，照樣打得開。
 * - 舊的流水號網址 /TW9475831/2026a001（share_no，杜杜龍 2026-12-12 早上的版本）照樣打得開，但不再發新的。
 * - 網址裡的會員編號不存資料庫，每次即時問會員中心（locker-code.ts）。
 */
import type { D1Database } from "../d1.ts";

/** 亂碼可用的字（杜杜龍 2026-12-12 確認）。 */
export const SHARE_CODE_CHARS = "23456789fhkmrtwxy";
export const SHARE_CODE_MIN = 3;
/** 新格式：2026-k7m（不夠用自動加長成 2026-k7m4…）。 */
export const SHARE_CODE_RE = new RegExp(`^\\d{4}-[${SHARE_CODE_CHARS}]{${SHARE_CODE_MIN},8}$`);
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
/** 一組新的亂碼編號（len 個字，例 2026-k7m）。 */
export function newShareCode(year: number, len = SHARE_CODE_MIN): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len * 2));
  let s = "";
  for (const b of bytes) {
    if (b >= 255 - (256 % SHARE_CODE_CHARS.length)) continue; // 去掉偏差，每個字機率一樣
    s += SHARE_CODE_CHARS[b % SHARE_CODE_CHARS.length];
    if (s.length === len) break;
  }
  return s.length === len ? `${year}-${s}` : newShareCode(year, len);
}
/** 這一年要用幾個字：已用的數量到達這個長度組合數的一半，就加一個字（4913 的一半＝2456 個檔案後改 4 個字）。 */
export function codeLenFor(usedThisYear: number): number {
  let len = SHARE_CODE_MIN;
  while (usedThisYear >= SHARE_CODE_CHARS.length ** len / 2 && len < 8) len++;
  return len;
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
  // 已用過的編號：檔案現在的編號＋已經發出去的舊編號（舊網址還要能開，不能再給別的檔案）。
  const [cur, old] = await Promise.all([
    db.prepare("SELECT share_code AS c FROM locker_items WHERE owner_sub = ? AND share_code IS NOT NULL").bind(owner).all<{ c: string }>(),
    db.prepare("SELECT code AS c FROM locker_share_alias WHERE owner_sub = ?").bind(owner).all<{ c: string }>().catch(() => ({ results: [] as { c: string }[] })),
  ]);
  const used = new Set([...cur.results, ...old.results].map((r) => r.c));
  const perYear = new Map<number, number>(); // 每一年已經用了幾個（決定亂碼幾個字）
  for (const c of cur.results) perYear.set(Number(c.c.slice(0, 4)), (perYear.get(Number(c.c.slice(0, 4))) ?? 0) + 1);
  const upd = db.prepare("UPDATE locker_items SET share_code = ? WHERE id = ? AND share_code IS NULL");
  const stmts = results.map((r) => {
    const y = twYear(r.created_at);
    const len = codeLenFor(perYear.get(y) ?? 0);
    let code = newShareCode(y, len);
    for (let tries = 0; used.has(code); tries++) code = newShareCode(y, tries > 50 ? len + 1 : len); // 一直撞到就多一個字
    used.add(code);
    perYear.set(y, (perYear.get(y) ?? 0) + 1);
    return upd.bind(code, r.id);
  });
  for (let i = 0; i < stmts.length; i += 400) await db.batch(stmts.slice(i, i + 400)).catch(() => undefined);
}

/** 網址最後一段 → 這位會員的哪個檔案（新編號、稍早發出的 5 個字舊編號、早上的流水號都認）；找不到回 null。 */
export async function itemIdByShareKey(db: D1Database, owner: string, raw: string): Promise<string | null> {
  const key = normalizeShareKey(raw);
  if (!key) return null;
  const hit = await db.prepare(`SELECT id FROM locker_items WHERE owner_sub = ? AND ${key.col} = ?`).bind(owner, key.value).first<{ id: string }>();
  if (hit) return hit.id;
  if (key.col !== "share_code") return null;
  const old = await db.prepare("SELECT a.item_id AS id FROM locker_share_alias a JOIN locker_items i ON i.id = a.item_id WHERE a.owner_sub = ? AND a.code = ?").bind(owner, key.value).first<{ id: string }>().catch(() => null);
  return old?.id ?? null;
}
