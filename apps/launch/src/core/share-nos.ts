import type { D1Database } from "../d1.ts";
/**
 * 教材分享網址的永久編號（杜杜龍 2026-12-11「分享定位網址要永久固定」）：
 * - 每門課裡的每個教材（區塊標題除外）一個固定數字，分享網址＝課程網址?數字；排序、搬區塊、刪別的教材都不會改變它。
 * - 第一次配號（這門課還沒有任何編號）：照目前畫面上的序號給，讓已經分享出去的 ?數字 網址照樣指到同一個教材。
 * - 之後新增的教材：由舊到新（資料庫寫入順序 rowid）接在最大號後面。
 * - 教材刪除後編號保留（lesson_share_nos 不刪），號碼不會再給別的教材；同一門課同一個號碼只能有一個教材（PRIMARY KEY）。
 * - 同時有兩個請求在配號：撞號的那筆會被略過（INSERT OR IGNORE），下次打開這門課再補配。
 */
export async function lessonShareNos(db: D1Database, courseId: string, ids: string[], shownPos: Map<string, number>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const read = async () => (await db.prepare("SELECT lesson_id, no FROM lesson_share_nos WHERE course_id = ?").bind(courseId).all<{ lesson_id: string; no: number }>()).results;
  let rows: { lesson_id: string; no: number }[];
  try {
    rows = await read();
  } catch {
    return out; // 資料表還沒建好（migration 未套用）：照舊用畫面序號
  }
  let max = 0;
  for (const r of rows) {
    out.set(r.lesson_id, r.no);
    max = Math.max(max, r.no);
  }
  const missing = ids.filter((x) => !out.has(x));
  if (!missing.length) return out;
  const plan: [string, number][] = [];
  if (!rows.length) {
    for (const x of missing) plan.push([x, shownPos.get(x) ?? 0]);
    let top = Math.max(0, ...plan.map((p) => p[1]));
    for (const p of plan) if (p[1] <= 0) p[1] = ++top;
  } else {
    const order = new Map<string, number>();
    for (let i = 0; i < missing.length; i += 90) {
      const part = missing.slice(i, i + 90);
      const r = await db.prepare(`SELECT id, rowid AS rid FROM lessons WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: string; rid: number }>();
      for (const x of r.results) order.set(x.id, x.rid);
    }
    const sorted = [...missing].sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER) || (shownPos.get(a) ?? 0) - (shownPos.get(b) ?? 0));
    for (const x of sorted) plan.push([x, ++max]);
  }
  const ins = db.prepare("INSERT OR IGNORE INTO lesson_share_nos (course_id, lesson_id, no) VALUES (?, ?, ?)");
  await db.batch(plan.map(([x, n]) => ins.bind(courseId, x, n)));
  out.clear();
  for (const r of await read()) out.set(r.lesson_id, r.no);
  return out;
}
