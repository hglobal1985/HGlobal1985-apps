/** 「內容」清單：搜尋、篩選、排序、一頁 40 列；照條件全選；勾起來的是什麼。 */
import type { Ctx } from "../../../kernel/ctx.ts";
import { many, rows, st } from "../../../kernel/db.ts";
import { fail } from "../../../kernel/http.ts";
import { isSuper, LIB_KINDS, LIB_MAX, LIB_SORT, LIB_STATE, LIB_WHO, type LibLook, type LibPage, type LibSort, type LibTag, type LibWho, norm, twDay } from "../../../shared.ts";
import { canTouch, type Item, itemsOf, kindAt, rowMaker, whoKeys } from "./items.ts";

const SIZE = 40;
const within = (c: Ctx, name: string, list: readonly { key: string }[]): string => ((v) => (list.some((x) => x.key === v) ? v : ""))(c.q(name) ?? "");
type Count = { id: string; n: number };
/** 依「最多人看」排：全部的次數只有這時候才要，記十分鐘。 */
async function viewsOf(c: Ctx): Promise<Map<string, number>> {
  const had = c.mem.note<Map<string, number>>("content.views");
  if (had) return had;
  const list = await rows<{ kind: string } & Count>(c.db, "SELECT kind, target_id AS id, views AS n FROM counts WHERE kind IN ('course', 'play') AND views > 0");
  const out = new Map(list.map((r) => [`${r.kind}:${r.id}`, r.n]));
  c.mem.keep("content.views", out, 600_000);
  return out;
}
const viewKey = (x: Item): string => (x.lesson ? `play:${x.lesson.play}` : x.album ? "" : `course:${x.course.id}`);

/** 照網址上的條件挑出來、排好。 */
async function chosen(c: Ctx): Promise<Item[]> {
  const [items, reach] = await Promise.all([itemsOf(c), c.reach()]);
  const today = twDay(c.ms);
  const kind = within(c, "kind", LIB_KINDS);
  const who = within(c, "who", LIB_WHO) as LibWho | "";
  const state = Object.hasOwn(LIB_STATE, c.q("state") ?? "") ? c.q("state") : "";
  const tags = (["cat", "brand", "series", "unit", "place"] as const).flatMap((k) => (c.q(k) ? [`${k}:${c.q(k)}`] : []));
  const words = (c.q("q") ?? "").split(/\s+/).map(norm).filter(Boolean).slice(0, 6);
  // 活動也是課程：選「課程」時一起列出來，選「活動」只列還沒結束的活動。
  const isKind = (x: Item) => !kind || (kind === "event" ? kindAt(x, today) === kind : x.kind === kind);
  const list = [...items.values()].filter(
    (x) => canTouch(reach, x) && isKind(x) && (!state || x.course.status === state) && (!who || whoKeys(x.course).includes(who)) && tags.every((t) => x.tags.has(t)) && words.every((w) => x.hay.includes(w)),
  );
  const by = (within(c, "sort", LIB_SORT) || "at") as LibSort;
  if (by === "name") return list.sort((a, b) => a.title.localeCompare(b.title, "zh-Hant"));
  if (by === "views") {
    const n = await viewsOf(c);
    return list.sort((a, b) => (n.get(viewKey(b)) ?? 0) - (n.get(viewKey(a)) ?? 0));
  }
  // 一次改很多張時，修改時間都一樣：再照建立的先後，不會亂跳。
  return list.sort((a, b) => b[by].localeCompare(a[by]) || b.course.createdAt.localeCompare(a.course.createdAt));
}
/** GET /admin/content?kind=&q=&state=&who=&cat=&brand=&series=&unit=&place=&sort=&after= */
export async function contentPage(c: Ctx): Promise<LibPage> {
  const [list, row] = await Promise.all([chosen(c), rowMaker(c)]);
  const from = c.qn("after", 0, 0, 100_000);
  const page = list.slice(from, from + SIZE);
  const ids = (pick: (x: Item) => string | false | undefined) => JSON.stringify(page.flatMap((x) => pick(x) || []));
  const [plays, courses, people] = page.length
    ? await many<[Count, Count, Count]>(
        c.db,
        st(c.db, "SELECT target_id AS id, views AS n FROM counts WHERE kind = 'play' AND target_id IN (SELECT value FROM json_each(?))", ids((x) => x.lesson?.play)),
        st(c.db, "SELECT target_id AS id, views AS n FROM counts WHERE kind = 'course' AND target_id IN (SELECT value FROM json_each(?))", ids((x) => !x.lesson && !x.album && !x.course.needsEnroll && x.course.id)),
        st(c.db, "SELECT course_id AS id, COUNT(*) AS n FROM enrollments WHERE course_id IN (SELECT value FROM json_each(?)) AND state = 'ok' GROUP BY course_id", ids((x) => !x.lesson && !x.album && x.course.needsEnroll && x.course.id)),
      )
    : [[], [], []];
  const n = new Map<string, number>([...plays.map((r): [string, number] => [`play:${r.id}`, r.n]), ...[...courses, ...people].map((r): [string, number] => [`course:${r.id}`, r.n])]);
  return { items: page.map((x) => ({ ...row(x), n: n.get(viewKey(x)) ?? 0 })), total: list.length, ...(from + SIZE < list.length ? { next: String(from + SIZE) } : {}) };
}
/** GET /admin/content/ids：照同樣的條件全部選起來。 */
export async function contentIds(c: Ctx): Promise<{ ids: string[] }> {
  return { ids: (await chosen(c)).slice(0, LIB_MAX).map((x) => x.id) };
}

/** 送來的編號 → 真的有、他也改得到的；順便照原本的順序。 */
export async function pickedOf(c: Ctx, ids: unknown): Promise<Item[]> {
  if (!Array.isArray(ids) || !ids.length) return fail(400, "bad_input", "請先勾要改的項目");
  if (ids.length > LIB_MAX) return fail(400, "too_many", `一次最多改 ${LIB_MAX} 個，請分批勾選`);
  const [items, reach] = await Promise.all([itemsOf(c), c.reach()]);
  return [...new Set(ids)].flatMap((id) => {
    const x = items.get(String(id));
    return x && canTouch(reach, x) ? [x] : [];
  });
}
const tally = (list: Iterable<readonly { key: string; label: string }[]>): LibTag[] => {
  const n = new Map<string, LibTag>();
  for (const tags of list) for (const t of tags) n.set(t.key, { ...t, n: (n.get(t.key)?.n ?? 0) + 1 });
  return [...n.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "zh-Hant"));
};
/** POST /admin/content/look { ids }：打開「標籤」「移到」之前，先知道勾起來的是什麼。 */
export async function lookContent(c: Ctx): Promise<LibLook> {
  const list = await pickedOf(c, (await c.body<{ ids?: unknown }>()).ids);
  const cards = list.filter((x) => !x.lesson && !x.album);
  const lessons = list.filter((x) => x.lesson);
  const own = (x: Item) => x.album?.block ?? x.course;
  return {
    names: list.slice(0, 300).map((x) => ({ id: x.id, title: x.title })), courses: cards.length, lessons: lessons.length, albums: list.length - cards.length - lessons.length, owner: isSuper(c.me),
    tags: tally(list.filter((x) => !x.lesson).map((x) => [...own(x).cats.map((t) => ({ key: `cat:${t}`, label: t })), ...own(x).brands.map((b) => ({ key: `brand:${b.id}`, label: b.name }))])),
    words: tally(lessons.map((x) => x.lesson!.words.map((w) => ({ key: w, label: w })))),
    shorts: lessons.filter((x) => x.kind === "short").length,
  };
}
