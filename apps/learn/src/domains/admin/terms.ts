/**
 * 分類、場地全站一起改名、合在一起、刪掉。沒有另外一份名單：課程上寫了什麼，選單就有什麼（domains/studio/options.ts），
 * 所以改名＝把每一門課、每一個區塊、品牌、系列範本上的字一起換掉。系列的改名和刪除用編輯那一區的（/studio/series）。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { audit } from "../../kernel/audit.ts";
import { many, parse, rows, st } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { cleanTerm, LIB_STATE, swapName, TERM_LABEL, type TermCourse, type TermKind, type TermRow, type TermsPage } from "../../shared.ts";
import { coverOf } from "../catalog/cards.ts";
import type { Course } from "../catalog/types.ts";
import { belongOf } from "../catalog/where.ts";
import { moveTag, moveTagBack } from "../depot/tags.ts";
import { commit, updateAll } from "../studio/bulk.ts";
import { UNSORTED } from "../studio/rules.ts";
import { swapTag, topicsWith } from "./topic-tags.ts";

const has = (kind: TermKind, x: Course, name: string): boolean => (kind === "place" ? x.location === name : x.cats.includes(name) || x.blocks.some((b) => b.cats.includes(name)));
const kindOf = (v: unknown): TermKind => (v === "cat" || v === "place" ? v : fail(400, "bad_kind", "不認得這一種"));

/** GET /admin/terms */
export async function termsPage(c: Ctx): Promise<TermsPage> {
  const [cat, topics] = await Promise.all([c.catalog(), c.settings("topics")]);
  const count = (names: (x: Course) => Iterable<string>, also: (name: string) => string[]): TermRow[] => {
    const n = new Map<string, number>();
    for (const x of cat.list) for (const name of new Set(names(x))) if (name) n.set(name, (n.get(name) ?? 0) + 1);
    return [...n].map(([name, k]) => ({ name, n: k, also: also(name) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "zh-Hant"));
  };
  const brands = [...cat.brands.values()];
  return {
    cat: count(
      (x) => [...x.cats, ...x.blocks.flatMap((b) => b.cats)],
      (name) => [...brands.filter((b) => b.cats.includes(name)).map((b) => `品牌「${b.name}」`), ...topics.groups.filter((g) => g.tags.includes(`cat:${name}`)).map((g) => `四種身分的「${g.name}」`)],
    ),
    place: count((x) => [x.location], () => []),
    series: [...cat.series.values()].map((s) => ({ id: s.id, name: s.name, title: s.title, n: s.courses.length, fixed: s.name === UNSORTED })),
  };
}
/** GET /admin/terms/courses?kind=&name=：哪些課在用。 */
export async function termCourses(c: Ctx): Promise<{ items: TermCourse[] }> {
  const cat = await c.catalog();
  const name = c.q("name") ?? "";
  const list = c.q("kind") === "series" ? (cat.series.get(name)?.courses ?? []) : cat.list.filter((x) => has(kindOf(c.q("kind")), x, name));
  return { items: list.slice(0, 500).map((x) => ({ id: x.id, title: x.title, path: x.path, pic: coverOf(x.art, x.series?.art), sub: [x.status === "published" ? "" : LIB_STATE[x.status], belongOf(x), x.starts].filter(Boolean).join("・") })) };
}

type Old = { id: string; v: string };
/** 原本的樣子整份記著，復原就放回去。 */
type Was = { cats: Record<"courses" | "blocks" | "brands", Old[]>; places: Old[]; templates: Old[]; /** 系列往下帶的地點。 */ rules?: Old[]; topics?: { from: string; to: string; ids: string[] }; /** 分類的短網址跟著換過去，分享出去的照樣打得開。 */ slugs?: { slug: string; moved: number }[]; /** 檔案下載的標籤跟著改名。 */ tag?: { from: string; to: string } };
type Template = { cats?: string[]; location?: string };
const WITH_CATS = ["courses", "blocks", "brands"] as const;

/** 資料庫裡現在寫著這個名字的（記憶體裡的目錄可能晚幾秒，改的時候以資料庫為準）。 */
async function wasNow(c: Ctx, kind: TermKind, name: string): Promise<Was> {
  const none = { courses: [], blocks: [], brands: [] };
  const templates = st(c.db, "SELECT id, template_json AS v FROM series WHERE template_json <> '{}'");
  const mine = (list: Old[]) => list.filter((r) => ((t) => (kind === "cat" ? !!t.cats?.includes(name) : t.location === name))(parse<Template>(r.v, {})));
  if (kind === "place") {
    const [places, t, rules] = await many<[Old, Old, Old]>(c.db, st(c.db, "SELECT id, location AS v FROM courses WHERE location = ?", name), templates, st(c.db, "SELECT id, rules_json AS v FROM series WHERE rules_json ->> 'location' = ?", name));
    return { cats: none, places, templates: mine(t), rules };
  }
  const [courses, blocks, brands, t] = await many<[Old, Old, Old, Old]>(c.db, ...WITH_CATS.map((x) => st(c.db, `SELECT id, cats_json AS v FROM ${x} WHERE EXISTS (SELECT 1 FROM json_each(cats_json) WHERE value = ?)`, name)), templates);
  return { cats: { courses, blocks, brands }, places: [], templates: mine(t) };
}
/** 那幾筆換成新的名字（to 是 null＝拿掉）。 */
function changed(c: Ctx, kind: TermKind, was: Was, from: string, to: string | null) {
  const cats = (v: string) => JSON.stringify(swapName(parse<string[]>(v, []), from, to) ?? []);
  const template = (v: string) => {
    const t = parse<Template>(v, {});
    return JSON.stringify(kind === "cat" ? { ...t, cats: swapName(t.cats ?? [], from, to) } : { ...t, location: to ?? "" });
  };
  return put(c, {
    cats: { courses: was.cats.courses.map((r) => ({ ...r, v: cats(r.v) })), blocks: was.cats.blocks.map((r) => ({ ...r, v: cats(r.v) })), brands: was.cats.brands.map((r) => ({ ...r, v: cats(r.v) })) },
    places: was.places.map((r) => ({ ...r, v: to ?? "" })),
    templates: was.templates.map((r) => ({ ...r, v: template(r.v) })),
    rules: (was.rules ?? []).map((r) => ({ ...r, v: template(r.v) })),
  });
}
const put = (c: Ctx, d: Was) => [
  ...WITH_CATS.map((t) => updateAll(c.db, t, d.cats[t].map((r) => ({ id: r.id, cats_json: r.v })))),
  updateAll(c.db, "courses", d.places.map((r) => ({ id: r.id, location: r.v }))),
  updateAll(c.db, "series", d.templates.map((r) => ({ id: r.id, template_json: r.v }))),
  updateAll(c.db, "series", (d.rules ?? []).map((r) => ({ id: r.id, rules_json: r.v }))),
];

/** POST /admin/terms { kind, from, to }：改名；to 已經有了就是合在一起。to 是空的＝全站拿掉。 */
export async function saveTerm(c: Ctx): Promise<{ undo: UndoInfo; n: number }> {
  const b = await c.body<{ kind?: unknown; from?: unknown; to?: unknown }>();
  const kind = kindOf(b.kind);
  const from = typeof b.from === "string" ? b.from : "";
  const to = cleanTerm(kind, b.to) || null;
  if (from === to) return fail(400, "same", "名字沒有改");
  const [cat, was, ids] = await Promise.all([c.catalog(), wasNow(c, kind, from), kind === "cat" && to ? topicsWith(c, `cat:${from}`) : []]);
  if (![...Object.values(was.cats), was.places, was.templates].some((x) => x.length)) return fail(404, "not_found", `現在沒有課用「${from}」這個${TERM_LABEL[kind]}`);
  if (kind === "cat") was.tag = { from, to: to ?? "" };
  // 併過去的那一個自己有短網址：這邊的變成舊的，一樣會轉過去。拿掉的分類不動，打開會說這一類還沒有教材。
  if (kind === "cat" && to) was.slugs = await rows<{ slug: string; moved: number }>(c.db, "SELECT slug, moved FROM slugs WHERE kind = 'cat' AND target_id = ?", from);
  const slugs = was.slugs?.length ? [st(c.db, "UPDATE slugs SET target_id = ?2, moved = max(moved, EXISTS (SELECT 1 FROM slugs WHERE kind = 'cat' AND target_id = ?2 AND moved = 0)) WHERE kind = 'cat' AND target_id = ?1", from, to)] : [];
  if (ids.length) was.topics = { from: `cat:${from}`, to: `cat:${to}`, ids };
  const n = cat.list.filter((x) => has(kind, x, from)).length;
  const both = !!to && cat.list.some((x) => has(kind, x, to));
  const label = to ? (both ? `「${from}」併到「${to}」` : `「${from}」改成「${to}」`) : `刪掉「${from}」`;
  const back = undoable(c, "admin.term", label, was);
  await commit(c, [...changed(c, kind, was, from, to), ...slugs, ...(was.tag ? moveTag(c, from, was.tag.to) : []), audit(c, to ? (both ? "term.merge" : "term.rename") : "term.remove", "term", from, `${TERM_LABEL[kind]}${label}（${n} 門課）`), back.stmt, bump(c.db, "catalog")]);
  if (was.topics) await swapTag(c, ids, was.topics.from, was.topics.to, `分類${label}，內容種類跟著換`);
  return { undo: back.undo, n };
}
export async function undoTerm(c: Ctx, d: Was): Promise<void> {
  const slugs = d.slugs?.length && d.tag ? d.slugs.map((r) => st(c.db, "UPDATE slugs SET target_id = ?, moved = ? WHERE slug = ? AND kind = 'cat'", d.tag!.from, r.moved, r.slug)) : [];
  await commit(c, [...put(c, d), ...slugs, ...(d.tag ? moveTagBack(c, d.tag.from, d.tag.to) : []), audit(c, "term.undo", "term", ""), bump(c.db, "catalog")]);
  if (d.topics) await swapTag(c, d.topics.ids, d.topics.to, d.topics.from, "復原內容種類的分類");
}
