/** 依分類、品牌、獎銜、職稱挑內容：一次只挑一種，網址可以分享。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { PICK_KINDS, pickHref, type PickGroup, type PickKind, type PickPage, twDay } from "../../shared.ts";
import { type Course, type CourseGate, type Lesson, courseCard, lessonRow } from "../catalog/index.ts";
import { newest, pageOf } from "./brand.ts";
import { shown } from "./heads.ts";

/** 這一筆教材屬於哪些：分類和品牌看課程和區塊，獎銜和職稱看分享的人。 */
function valuesOf(kind: PickKind, l: Lesson): string[] {
  if (kind === "cat") return [...l.course.cats, ...(l.block?.cats ?? [])];
  if (kind === "brand") return [...l.course.brands, ...(l.block?.brands ?? [])].map((b) => b.id);
  const who = l.people.filter((p) => p.role === "speaker");
  return kind === "rank" ? who.map((p) => p.rank).filter((r) => r && r !== "none") : who.flatMap((p) => p.title.split(/[、,，]/).map((t) => t.trim())).filter(Boolean);
}
const ofCourse = (kind: PickKind, x: Course, value: string): boolean => (kind === "cat" ? x.cats.includes(value) : kind === "brand" && x.brands.some((b) => b.id === value));
const lessonsOf = (g: CourseGate, list: readonly Course[]): Lesson[] => list.flatMap((x) => x.lessons).filter((l) => g.lesson(l).see);

/** GET /find/picks：每一種有哪些可以挑、各有幾筆。 */
export async function picks(c: Ctx): Promise<{ groups: PickGroup[] }> {
  const [cat, g, ranks] = await Promise.all([c.catalog(), c.gate(), ranksOf(c)]);
  const lessons = lessonsOf(g, shown(g, cat.list, twDay(c.ms)));
  const level = new Map(ranks.map((r) => [r.code, r.level]));
  const groups = (Object.keys(PICK_KINDS) as PickKind[]).map((kind): PickGroup => {
    const n = new Map<string, number>();
    for (const l of lessons) for (const v of new Set(valuesOf(kind, l))) n.set(v, (n.get(v) ?? 0) + 1);
    const label = (v: string) => (kind === "brand" ? (cat.brands.get(v)?.name ?? "") : kind === "rank" ? g.rankName(v) : v);
    const items = [...n].map(([value, count]) => ({ value, label: label(value), n: count })).filter((x) => x.label);
    // 獎銜照階梯由高到低，其他的多的在前面。
    return { kind, items: items.sort((a, b) => (kind === "rank" ? (level.get(b.value) ?? 0) - (level.get(a.value) ?? 0) : b.n - a.n || a.label.localeCompare(b.label, "zh-Hant"))) };
  });
  return { groups: groups.filter((x) => x.items.length) };
}
/** GET /find/pick?kind=cat&value=事業&after= */
export async function pick(c: Ctx): Promise<PickPage> {
  const kind = c.q("kind") as PickKind;
  const value = c.q("value") ?? "";
  if (!(kind in PICK_KINDS) || !value) return fail(400, "bad_pick", "請先選要看哪一種");
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const list = shown(g, cat.list, twDay(c.ms));
  const rows = newest(lessonsOf(g, list).filter((l) => valuesOf(kind, l).includes(value)));
  const { page, next } = pageOf(rows, c.q("after"));
  const label = kind === "brand" ? (cat.brands.get(value)?.name ?? "") : kind === "rank" ? g.rankName(value) : value;
  const courses = c.q("after") ? [] : list.filter((x) => ofCourse(kind, x, value)).sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? "")).slice(0, 60).map((x) => courseCard(c, g, x));
  const slug = cat.slugOf.get(`${kind}:${value}`);
  return { kind, value, label, path: slug ? `/${slug}` : pickHref(kind, value), courses, items: page.map((l) => lessonRow(g, l)), total: rows.length, next };
}
