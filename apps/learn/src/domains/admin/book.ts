/** 「三種身分看得到什麼」要用的目錄：上架的課、教材、系列卡、品牌卡、標籤。同一份目錄只算一次。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { AudienceBook, BookBand, BookLesson } from "../../shared.ts";
import { courseTags, lessonTags } from "../catalog/access.ts";
import { coverOf } from "../catalog/cards.ts";
import type { Catalog, Course, Lesson } from "../catalog/types.ts";

const books = new WeakMap<Catalog, AudienceBook>();
const listed = (c: Course): boolean => c.status === "published" && c.scope !== "link_login" && c.scope !== "link_guest";
/** 短影音會推的：看得到畫面、還在的影片（整堂的完整版太長，不推）。 */
const reelable = (l: Lesson): boolean => !!l.media && l.media.type !== "audio" && !l.media.dead && !l.isFull;

export async function bookOf(c: Ctx): Promise<AudienceBook> {
  const cat = await c.catalog();
  let book = books.get(cat);
  if (!book) books.set(cat, (book = build(cat)));
  return book;
}
function build(cat: Catalog): AudienceBook {
  const list = cat.list.filter(listed);
  const videos = list.reduce((n, c) => n + c.lessons.filter(reelable).length, 0);
  const lessons: BookLesson[] = [];
  const count = new Map<string, number>();
  list.forEach((c, i) => {
    const own = new Set(courseTags(c));
    for (const l of c.lessons) {
      const tags = lessonTags(l);
      const w = reelable(l) && videos ? Math.round((100_000 / videos)) / 1000 : 0;
      if (w) for (const t of tags) count.set(t, (count.get(t) ?? 0) + 1);
      lessons.push({ id: l.id, c: i, title: l.title, block: l.block?.id ?? null, brands: l.block?.brands.map((b) => b.id) ?? [], tags: tags.filter((t) => !own.has(t)), w });
    }
  });
  const bands: BookBand[] = [
    ...[...cat.series.values()].map((s): BookBand => ({ key: `series:${s.id}`, title: s.title || s.name, head: s.courses.find((c) => c.head !== "brands")?.head ?? "courses", n: s.courses.filter(listed).length })),
    ...[...cat.brands.values()].map((b): BookBand => ({ key: `brand:${b.id}`, title: b.name, head: "brands", n: list.filter((c) => c.head === "brands" && c.brands.includes(b)).length })),
  ];
  const nameOf = (key: string): string => {
    const id = key.slice(key.indexOf(":") + 1);
    if (key.startsWith("brand:")) return cat.brands.get(id)?.name ?? "";
    if (key.startsWith("series:")) return cat.series.get(id)?.title || cat.series.get(id)?.name || "";
    return id;
  };
  const cats = list.flatMap((c) => [...c.cats, ...c.blocks.flatMap((b) => b.cats)]).map((x) => `cat:${x}`);
  const keys = new Set([...cats, ...bands.map((b) => b.key), ...count.keys()]);
  return {
    courses: list.map((c) => ({ id: c.id, title: c.title, head: c.head, series: c.series?.id ?? null, brands: c.brands.map((b) => b.id), tags: courseTags(c), scope: c.scope, n: c.learn.length, pic: coverOf(c.art, c.series?.art ?? null) })),
    lessons,
    blocks: list.flatMap((c, i) => c.blocks.filter((b) => b.title).map((b) => ({ id: b.id, c: i, title: b.title }))),
    bands: bands.sort((a, b) => a.head.localeCompare(b.head)),
    tags: [...keys].map((key) => ({ key, label: nameOf(key), n: count.get(key) ?? 0 })).filter((t) => t.label).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "zh-Hant")),
  };
}
