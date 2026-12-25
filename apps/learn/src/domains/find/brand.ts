/** 品牌頁：掛這個品牌的課，和底下全部的教材（可以只看影片、PDF…）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { notFound } from "../../kernel/http.ts";
import { type BrandPage, ROW_KINDS, type RowKind, rowKind, twDay } from "../../shared.ts";
import { type Brand, type Catalog, type CourseGate, type Lesson, brandPath, courseCard, lessonRow, pubUrl } from "../catalog/index.ts";
import { followOf } from "../social/follow.ts";
import { shown } from "./heads.ts";

export const PAGE = 40;
export const dayOf = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);
/** 新的在上面；同一天的照課程裡的順序。 */
export const newest = (list: readonly Lesson[]): Lesson[] => [...list].sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || a.course.no - b.course.no || a.pos - b.pos);
/** 掛這個品牌的教材：整門課掛的，或那一個區塊掛的。 */
export const lessonsOfBrand = (cat: Catalog, g: CourseGate, b: Brand): Lesson[] => [...cat.lessons.values()].filter((l) => l.course.status === "published" && (l.course.brands.includes(b) || l.block?.brands.includes(b)) && g.lesson(l).see);
/** 一頁一頁給：after＝上一頁最後一筆的編號。 */
export function pageOf(list: readonly Lesson[], after: string | null | undefined): { page: Lesson[]; next: string | null } {
  const from = after ? list.findIndex((l) => l.id === after) + 1 : 0;
  const page = list.slice(from, from + PAGE);
  return { page, next: from + PAGE < list.length ? page.at(-1)!.id : null };
}

/** GET /brands/:id?kind=video&after=（編號或名稱都可以）。 */
export async function brandPage(c: Ctx): Promise<BrandPage> {
  const [cat, g, reach] = await Promise.all([c.catalog(), c.gate(), c.reach()]);
  const key = c.params.id!;
  const b = cat.brands.get(key) ?? [...cat.brands.values()].find((x) => x.name === key || x.slug === key) ?? notFound("這個品牌");
  const all = newest(lessonsOfBrand(cat, g, b)).map((l) => ({ l, kind: rowKind(lessonRow(g, l)) }));
  const courses = shown(g, cat.list, twDay(c.ms)).filter((x) => x.brands.includes(b));
  if (!all.length && !courses.length && !reach.all) return notFound("這個品牌");
  const kinds = (Object.keys(ROW_KINDS) as RowKind[]).map((kind) => ({ kind, n: all.filter((x) => x.kind === kind).length })).filter((x) => x.n);
  const kind = c.q("kind");
  const { page, next } = pageOf(all.filter((x) => !kind || x.kind === kind).map((x) => x.l), c.q("after"));
  const { follow, views } = await followOf(c, c.viewer?.id ?? null, "brand", b.id);
  return {
    id: b.id, name: b.name, path: brandPath(b), logo: b.logo ? { src: pubUrl(b.logo, b.ver) } : null, pic: b.bg ? { src: pubUrl(b.bg, b.ver) } : null, color: b.bgColor,
    follow, views, courses: courses.map((x) => courseCard(c, g, x)), items: page.map((l) => lessonRow(g, l)), next, kinds, edit: reach.all,
  };
}
