/** 找課搜尋框下面那一列「大家常找」：後台設定的標籤排最前面，不夠的用最近大家真的常搜尋的詞補到二十個；沒有那麼多就少幾個，不硬湊。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { addDays, isListed, norm, twDay } from "../../shared.ts";
import { recipesOn } from "../recipes/data.ts";

export const HOT = 20;
/** 看最近幾天的；同一個詞至少找過幾次才算常找。 */
const DAYS = 30;
const LEAST = 2;
/** 補的詞最多幾個字（和後台的標籤一樣）。 */
const LONG = 12;
/** 算一次記這麼久：大家看到的都一樣，不用每次打開都查。 */
const KEEP = 3600_000;

/**
 * 搜尋紀錄什麼都有可能（不雅的字、人名、會員編號）：只收「正好出現在公開的課程、系列、品牌、分類、食譜名稱裡」的詞，
 * 人名和有一長串數字的不收。words＝找最多次的在前面；titles＝公開的名稱；people＝上台的人叫什麼。
 */
export function pickHot(tags: readonly string[], words: readonly string[], titles: readonly string[], people: readonly string[], most = HOT): string[] {
  const out = [...tags].slice(0, most);
  const flat = titles.map((t) => t.normalize("NFKC"));
  const names = people.map(norm).filter((n) => n.length > 1);
  for (const w of words) {
    if (out.length >= most) break;
    const q = w.normalize("NFKC").trim().toLowerCase();
    const key = norm(q);
    if ([...key].length < 2 || [...q].length > LONG || /\d{3}|^\d+$/.test(key)) continue;
    if (names.some((n) => n.includes(key) || key.includes(n))) continue;
    // 「淨水」「淨水器」只留一個。
    if (out.some((x) => norm(x).includes(key) || key.includes(norm(x)))) continue;
    const at = flat.find((t) => t.toLowerCase().includes(q));
    // 大小寫照正式的名稱寫。
    if (at) out.push(at.slice(at.toLowerCase().indexOf(q)).slice(0, q.length));
  }
  return out;
}
async function often(c: Ctx): Promise<string[]> {
  const had = c.mem.note<string[]>("find.often");
  if (had) return had;
  const from = addDays(twDay(c.ms), -DAYS);
  const [log, cat, recipes] = await Promise.all([
    rows<{ q: string }>(c.db, "SELECT q FROM search_log WHERE day > ? GROUP BY q HAVING SUM(n) >= ? AND MAX(found) > 0 ORDER BY SUM(n) DESC, q LIMIT 400", from, LEAST),
    c.catalog(), recipesOn(c),
  ]);
  const open = cat.list.filter((x) => isListed(x) && x.scope === "all");
  const series = [...cat.series.values()].filter((s) => s.courses.some((x) => isListed(x) && x.scope === "all"));
  const titles = [...series.flatMap((s) => [s.title, s.name]), ...open.flatMap((x) => [x.title, ...x.cats]), ...[...cat.brands.values()].flatMap((b) => [b.name, ...b.cats]), ...recipes.map((r) => r.title)];
  const list = pickHot([], log.map((r) => r.q), titles.filter(Boolean), [...cat.people.values()].map((p) => p.name));
  c.mem.keep("find.often", list, KEEP);
  return list;
}
/** 讀不到搜尋紀錄時只給後台設定的，不可以讓找課整頁打不開。 */
export async function hotWords(c: Ctx): Promise<string[]> {
  const { tags } = await c.settings("search");
  if (tags.length >= HOT) return tags.slice(0, HOT);
  const more = await often(c).catch((e: unknown) => (console.error("找課：大家常找讀不到", (e as Error).message), []));
  return [...tags, ...more.filter((w) => !tags.some((t) => norm(t).includes(norm(w)) || norm(w).includes(norm(t))))].slice(0, HOT);
}
