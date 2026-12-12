/**
 * Line儲存櫃檔案的會員編號分享網址（杜杜龍 2026-12-12）：/TW9475831/2026a001。
 * - 編號＝檔案存進來那一年（台灣時間）＋流水號：a001～a999、b001…z999，用完接 aa001、ab001…（字母像 Excel 欄名一樣往上加）。
 * - 每位會員、每一年各自從 a001 開始；照存進來的先後配號，之後搬資料夾、改名都不變；刪掉的號碼不再使用（locker_share_seq 記用到第幾號）。
 * - 網址裡的會員編號不存資料庫，每次即時問會員中心（locker-code.ts）。
 */
import type { D1Database } from "../d1.ts";

/** 第 n 號（從 1 開始）→ a001、z999、aa001… */
export function shareLabel(year: number, n: number): string {
  let k = Math.floor((n - 1) / 999) + 1; // 第幾組字母（1＝a）
  const num = ((n - 1) % 999) + 1;
  let letters = "";
  while (k > 0) {
    k--;
    letters = String.fromCharCode(97 + (k % 26)) + letters;
    k = Math.floor(k / 26);
  }
  return `${year}${letters}${String(num).padStart(3, "0")}`;
}
/** 網址最後一段是不是檔案編號（2026a001、2026aa001）。 */
export const SHARE_NO_RE = /^\d{4}[a-z]{1,3}\d{3}$/;
/** 存進來的時間 → 台灣時間的年份。 */
export const twYear = (createdAt: string): number => new Date((Date.parse(createdAt) || Date.now()) + 8 * 3600_000).getUTCFullYear();

/** 幫這位會員還沒有編號的檔案配號（照存進來的先後）。同時有兩個請求在配號時，撞號的那次整批放棄，下次再補。 */
export async function ensureShareNos(db: D1Database, owner: string): Promise<void> {
  const { results } = await db.prepare("SELECT id, created_at FROM locker_items WHERE owner_sub = ? AND share_no IS NULL ORDER BY created_at, rowid LIMIT 2000").bind(owner).all<{ id: string; created_at: string }>();
  if (!results.length) return;
  const seq = new Map<number, number>();
  for (const r of (await db.prepare("SELECT year, last FROM locker_share_seq WHERE owner_sub = ?").bind(owner).all<{ year: number; last: number }>()).results) seq.set(r.year, r.last);
  const upd = db.prepare("UPDATE locker_items SET share_no = ? WHERE id = ? AND share_no IS NULL");
  const stmts = results.map((r) => {
    const y = twYear(r.created_at);
    const n = (seq.get(y) ?? 0) + 1;
    seq.set(y, n);
    return upd.bind(shareLabel(y, n), r.id);
  });
  const up = db.prepare("INSERT INTO locker_share_seq (owner_sub, year, last) VALUES (?, ?, ?) ON CONFLICT(owner_sub, year) DO UPDATE SET last = MAX(last, excluded.last)");
  for (const [y, n] of seq) stmts.push(up.bind(owner, y, n));
  await db.batch(stmts).catch(() => undefined);
}
