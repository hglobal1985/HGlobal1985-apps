import type { D1Database } from "../d1.ts";
import { parseExtraSharers } from "./library.ts";

/** 分享者名字的比對鍵：去掉所有空白、轉小寫（「余 鴻」＝「余鴻」）。 */
export const nameKey = (s: string): string => s.replace(/\s+/g, "").toLowerCase();

/** 所有課程裡出現過的分享者（主分享者＋其他分享者）：名字鍵 → { 顯示名, 出現在哪些課程與幾堂 }。 */
export async function sharerIndex(db: D1Database): Promise<Map<string, { name: string; courses: Set<string>; lessons: number }>> {
  const { results } = await db.prepare("SELECT course_id, sharer, extra_sharers FROM lessons WHERE sharer <> '' OR extra_sharers <> '[]'").all<{ course_id: string; sharer: string; extra_sharers: string }>();
  const out = new Map<string, { name: string; courses: Set<string>; lessons: number }>();
  for (const r of results) {
    for (const n of [r.sharer, ...parseExtraSharers(r.extra_sharers).map((x) => x.name)]) {
      const name = n.trim();
      if (!name) continue;
      const k = nameKey(name);
      const e = out.get(k) ?? { name, courses: new Set<string>(), lessons: 0 };
      e.courses.add(r.course_id);
      e.lessons++;
      out.set(k, e);
    }
  }
  return out;
}

/** 這位會員「本人分享過」的課程編號（沒有綁定任何名字就是空的，只多一次很快的查詢）。 */
export async function sharerCourseIds(db: D1Database, sub: string): Promise<Set<string>> {
  const { results } = await db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(sub).all<{ name_key: string }>();
  if (!results.length) return new Set();
  const keys = new Set(results.map((r) => r.name_key));
  const idx = await sharerIndex(db);
  const out = new Set<string>();
  for (const k of keys) for (const id of idx.get(k)?.courses ?? []) out.add(id);
  return out;
}
