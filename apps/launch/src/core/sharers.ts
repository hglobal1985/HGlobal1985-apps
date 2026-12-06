import type { D1Database } from "../d1.ts";
import { lookupSharerRank, lookupSharerTitle } from "../central.ts";
import type { Env } from "../d1.ts";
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

/**
 * 分享者姓名打字建議（關聯詞）：用過的分享者（第 1 位與「其他分享者」）、主講人，加上已綁定會員的分享者名字（去重）。
 * 已綁定的排最前面、其餘用得多的在前（杜杜龍 2026-12-05 回報：已綁定的人打字時不會出現關聯詞——原本漏了其他分享者、主題教材與只有綁定紀錄的名字）。
 */
export async function sharerNameHints(db: D1Database, q: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT name, SUM(n) AS n, MAX(b) AS b FROM (
         SELECT trim(sharer) AS name, 1 AS n, 0 AS b FROM lessons WHERE kind IN ('chapter', 'material') AND sharer <> ''
         UNION ALL SELECT trim(json_extract(j.value, '$.name')), 1, 0 FROM lessons, json_each(CASE WHEN json_valid(lessons.extra_sharers) THEN lessons.extra_sharers ELSE '[]' END) j WHERE lessons.extra_sharers NOT IN ('', '[]')
         UNION ALL SELECT trim(teacher), 1, 0 FROM courses WHERE teacher <> ''
         UNION ALL SELECT trim(sharer_name), 0, 1 FROM sharer_links
       ) WHERE name IS NOT NULL AND name <> '' AND instr(name, ?) > 0 GROUP BY name ORDER BY b DESC, n DESC, name LIMIT 20`,
    )
    .bind(q)
    .all<{ name: string }>();
  return results.map((r) => r.name);
}

/**
 * 已綁定會員的分享者，自動帶出中央會員資料的獎銜與頭銜（杜杜龍 2026-12-06）：教材沒有手動指定獎銜／職稱時，前台顯示用；
 * 有手動輸入的永遠以手動為主（同一個人不同年份的教材獎銜職稱可能不同）。Amway／會員資料只放記憶體短暫快取、不寫資料庫。
 * 回傳：名字鍵 → { 獎銜名稱, 頭銜 }（沒綁定、中央讀不到的名字不在裡面）。一次最多查 30 位會員。
 */
export async function autoSharerInfo(db: D1Database, env: Env, names: string[]): Promise<Map<string, { rankName: string; title: string }>> {
  const out = new Map<string, { rankName: string; title: string }>();
  const keys = [...new Set(names.map((n) => nameKey(n.trim())).filter(Boolean))];
  if (!keys.length) return out;
  // 綁定表很小：整張讀出來再比對（D1 一次最多 100 個參數，名字多時不能用 IN）。
  const want = new Set(keys);
  const results = (await db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>()).results.filter((r) => want.has(r.name_key));
  const subs = [...new Set(results.map((r) => r.member_sub))].slice(0, 30);
  if (!subs.length) return out;
  const info = new Map<string, { rankName: string; title: string }>();
  await Promise.all(
    subs.map(async (sub) => {
      const [rank, title] = await Promise.all([lookupSharerRank(env.CENTRAL_SERVICE_SECRET, sub).catch(() => null), lookupSharerTitle(env.CENTRAL_SERVICE_SECRET, sub).catch(() => "")]);
      info.set(sub, { rankName: rank?.rankLabel ?? "", title });
    }),
  );
  for (const r of results) {
    const v = info.get(r.member_sub);
    if (v && (v.rankName || v.title)) out.set(r.name_key, v);
  }
  return out;
}
