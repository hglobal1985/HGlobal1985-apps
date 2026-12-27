/** 依分類、品牌、獎銜、傳統職業、哪裡辦的挑內容，或看找課的一整區（標題右邊的「全部」）：一次只挑一種，網址可以分享。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import { ALL_CENTERS, byHq, centersIn, centerTitle, HEAD_PAGE, type HeadKey, HQ_UNIT, isPickBy, PICK_KINDS, type PickBy, pickHref, type PickGroup, type PickKind, type PickPage, twDay, type Unit } from "../../shared.ts";
import { type Course, type CourseGate, type Lesson, courseCard, lessonRow } from "../catalog/index.ts";
import { newest, pageOf } from "./brand.ts";
import { shown } from "./heads.ts";

/** 哪裡辦的：總部、全部教育中心，加上每一個主辦的中心。 */
function placesOf(x: Course): string[] {
  const centers = centersIn(x.hosts).map((h) => h.unit!);
  return [...(byHq(x.hosts, x.guidanceUnit) ? [HQ_UNIT] : []), ...(centers.length ? [ALL_CENTERS, ...centers] : [])];
}
const BIG: Record<string, string> = { [HQ_UNIT]: "總部", [ALL_CENTERS]: "教育中心" };
/** 這一門課在找課的哪幾區：自己那一區，教育中心主辦的也算教育中心。 */
const headsIn = (x: Course): HeadKey[] => [x.head, ...(centersIn(x.hosts).length ? ["centers" as const] : [])];
/** 這一筆教材屬於哪些：分類和品牌看課程和區塊，獎銜和傳統職業看分享的人。 */
function valuesOf(kind: PickBy, l: Lesson): string[] {
  if (kind === "head") return headsIn(l.course);
  if (kind === "place") return placesOf(l.course);
  if (kind === "cat") return [...l.course.cats, ...(l.block?.cats ?? [])];
  if (kind === "brand") return [...l.course.brands, ...(l.block?.brands ?? [])].map((b) => b.id);
  const who = l.people.filter((p) => p.role === "speaker");
  return kind === "rank" ? who.map((p) => p.rank).filter((r) => r && r !== "none") : who.flatMap((p) => p.title.split(/[、,，]/).map((t) => t.trim())).filter(Boolean);
}
const ofCourse = (kind: PickBy, x: Course, value: string): boolean => (kind === "head" ? (headsIn(x) as string[]).includes(value) : kind === "place" ? placesOf(x).includes(value) : kind === "cat" ? x.cats.includes(value) : kind === "brand" && x.brands.some((b) => b.id === value));
const lessonsOf = (g: CourseGate, list: readonly Course[]): Lesson[] => list.flatMap((x) => x.lessons).filter((l) => g.lesson(l).see);

const placeName = (units: readonly Unit[], v: string): string => BIG[v] ?? centerTitle(units.find((u) => u.id === v)?.name ?? "");

/** GET /find/picks：每一種有哪些可以挑、各有幾筆。 */
export async function picks(c: Ctx): Promise<{ groups: PickGroup[] }> {
  const [cat, g, ranks, units] = await Promise.all([c.catalog(), c.gate(), ranksOf(c), unitsList(c)]);
  const list = shown(g, cat.list, twDay(c.ms));
  const lessons = lessonsOf(g, list);
  // 中心照會員中心的順序；總部、教育中心固定在最前面。
  const at = new Map([...[...units].sort((a, b) => a.pos - b.pos).map((u) => u.id), ALL_CENTERS, HQ_UNIT].map((id, i) => [id, id === HQ_UNIT ? -2 : id === ALL_CENTERS ? -1 : i]));
  const level = new Map(ranks.map((r) => [r.code, r.level]));
  const groups = (Object.keys(PICK_KINDS) as PickKind[]).map((kind): PickGroup => {
    const n = new Map<string, number>();
    // 哪裡辦的算課程：還沒有教材的活動也要找得到。
    for (const of of kind === "place" ? list.map(placesOf) : lessons.map((l) => valuesOf(kind, l))) for (const v of new Set(of)) n.set(v, (n.get(v) ?? 0) + 1);
    const label = (v: string) => (kind === "brand" ? (cat.brands.get(v)?.name ?? "") : kind === "rank" ? g.rankName(v) : kind === "place" ? placeName(units, v) : v);
    const items = [...n].map(([value, count]) => ({ value, label: label(value), n: count })).filter((x) => x.label);
    // 獎銜照階梯由高到低，其他的多的在前面。
    return { kind, items: items.sort((a, b) => (kind === "place" ? (at.get(a.value) ?? 999) - (at.get(b.value) ?? 999) : kind === "rank" ? (level.get(b.value) ?? 0) - (level.get(a.value) ?? 0) : b.n - a.n || a.label.localeCompare(b.label, "zh-Hant"))) };
  });
  return { groups: groups.filter((x) => x.items.length) };
}
/** GET /find/pick?kind=cat&value=事業&after= */
export async function pick(c: Ctx): Promise<PickPage> {
  const [kind, value] = [c.q("kind"), c.q("value") ?? ""];
  if (!isPickBy(kind) || !value) return fail(400, "bad_pick", "請先選要看哪一種");
  // 人物、檔案、頻道、食譜、相簿有自己的頁。
  if (kind === "head" && HEAD_PAGE[value as HeadKey] !== pickHref(kind, value)) return notFound("這一區");
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const list = shown(g, cat.list, twDay(c.ms));
  const rows = newest(lessonsOf(g, list).filter((l) => valuesOf(kind, l).includes(value)));
  const { page, next } = pageOf(rows, c.q("after"));
  const label = kind === "head" ? ((await c.settings("heads")).list.find((x) => x.key === value)?.title ?? "") : kind === "brand" ? (cat.brands.get(value)?.name ?? "") : kind === "rank" ? g.rankName(value) : kind === "place" ? placeName(await unitsList(c), value) : value;
  const courses = c.q("after") ? [] : list.filter((x) => ofCourse(kind, x, value)).sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? "")).slice(0, kind === "place" || kind === "head" ? 300 : 60).map((x) => courseCard(c, g, x));
  const slug = cat.slugOf.get(`${kind}:${value}`);
  return { kind, value, label, path: slug ? `/${slug}` : pickHref(kind, value), courses, items: page.map((l) => lessonRow(g, l)), total: rows.length, next };
}
