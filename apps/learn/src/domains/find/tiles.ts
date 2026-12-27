/** 清單、搜尋結果裡的一列：課程、教材、區塊、系列、品牌、中心、人物。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { TileSource } from "../../kernel/tiles.ts";
import type { Tile, TileRef } from "../../shared.ts";
import { type Course, type CourseGate, type Lesson, belongOf, brandPath, courseCover, coverOf, lessonPic, logoOf, pubUrl, secondsOf, seriesOf, seriesPath } from "../catalog/index.ts";
import { bookOf, centersList, coursesOf, coverPics, nameOf } from "../centers/data.ts";
import { centerPath } from "../catalog/index.ts";
import { allOf, pathOf, rosterId, saysOf } from "../people/who.ts";

const base = { tint: "", on: null, seconds: 0, gate: null };
const names = (l: Lesson | null): string => (l?.people ?? []).filter((p) => p.role === "speaker").map((p) => p.person.name).slice(0, 3).join("、");
/** 下架、草稿、這種身分看不到的都不列。 */
const showable = (g: CourseGate, x: Course): boolean => x.status === "published" && g.course(x).see;

export function courseTile(g: CourseGate, x: Course): Tile {
  const host = x.hosts.map((h) => h.name).join("、");
  return { ...base, kind: "course", id: x.id, path: x.path, title: x.title, sub: [seriesOf(x) ? belongOf(x) : "", names(x.lead), host || belongOf(x)].filter(Boolean).slice(0, 2).join("・"), pic: courseCover(x), tint: x.tint, on: x.starts, gate: g.course(x) };
}
/** on＝顯示在哪一門課的頁面上（連結區塊帶進來的教材，網址用那一頁）。 */
export function lessonTile(g: CourseGate, l: Lesson, on: Course = l.course): Tile {
  const no = on.nos.get(l.id);
  return { ...base, kind: "lesson", id: l.id, path: no ? `${on.path}?${no}` : on.path, title: l.title, sub: [names(l), on.title].filter(Boolean).join("・"), pic: lessonPic(l) ?? coverOf(on.art, on.series?.art ?? null), tint: on.tint, on: l.on ?? l.course.starts, seconds: secondsOf(l), gate: g.lesson(l) };
}
const each = <T,>(refs: TileRef[], find: (r: TileRef) => T | null | undefined, make: (x: T, r: TileRef) => Tile | null): Tile[] =>
  refs.flatMap((r) => {
    const x = find(r);
    const t = x && make(x, r);
    return t ? [t] : [];
  });

export const findTiles: TileSource = {
  course: async (c, refs) => {
    const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
    return each(refs, (r) => cat.courses.get(r.id), (x) => (showable(g, x) ? courseTile(g, x) : null));
  },
  lesson: async (c, refs) => {
    const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
    return each(refs, (r) => cat.lessons.get(r.id), (l, r) => {
      const on = (r.on && cat.courses.get(r.on)) || l.course;
      return showable(g, on) && g.lesson(l).see ? lessonTile(g, l, on) : null;
    });
  },
  block: async (c, refs) => {
    const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
    return each(refs, (r) => cat.blocks.get(r.id), (b) => {
      if (!showable(g, b.course) || !g.block(b).see) return null;
      const first = b.lessons.find((l) => lessonPic(l));
      return { ...base, kind: "block", id: b.id, path: `${b.course.path}?block=${b.id}`, title: b.title, sub: `${b.course.title}・${b.lessons.length} 個教材`, pic: (first && lessonPic(first)) ?? coverOf(b.course.art, b.course.series?.art ?? null), tint: b.course.tint, gate: g.block(b) };
    });
  },
  series: async (c, refs) => {
    const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
    return each(refs, (r) => cat.series.get(r.id), (s) => {
      const list = s.courses.filter((x) => showable(g, x));
      return list.length ? { ...base, kind: "series", id: s.id, path: seriesPath(s), title: s.title || s.name, sub: `${list.length} 門課程`, pic: coverOf(s.art, null) ?? coverOf(list[0]!.art, null), tint: list[0]!.tint } : null;
    });
  },
  brand: async (c, refs) => {
    const cat = await c.catalog();
    return each(refs, (r) => cat.brands.get(r.id), (b) => ({ ...base, kind: "brand", id: b.id, path: brandPath(b), title: b.name, sub: b.cats.join("、"), pic: b.bg ? { src: pubUrl(b.bg, b.ver) } : logoOf(b) }));
  },
  center: async (c, refs) => {
    const [cat, g, book, units] = await Promise.all([c.catalog(), c.gate(), bookOf(c), centersList(c)]);
    return each(refs, (r) => units.find((u) => u.id === r.id), (u) => ({ ...base, kind: "center", id: u.id, path: centerPath(cat, u.id), title: nameOf(book, u), sub: `${coursesOf(cat, u).filter((x) => showable(g, x)).length} 門課程`, pic: coverPics(book, u.id)[0] ?? null }));
  },
  person: async (c: Ctx, refs) => {
    const [cat, ranks, faces] = await Promise.all([c.catalog(), ranksOf(c), facesOf(c)]);
    const who = refs.map((r) => ({ r, p: allOf(cat, r.id)[0] ?? null }));
    const cards = await c.roster.cards(who.map((x) => (x.p ? rosterId(x.p) : x.r.id)));
    return who.flatMap(({ r, p }) => {
      const card = cards.get(p ? rosterId(p) : r.id);
      if (!p && !card) return [];
      const says = saysOf(card, p, ranks);
      const [pic] = facesFor(faces, card ?? null, p?.id);
      return [{ ...base, kind: "person" as const, id: r.id, path: pathOf(card, p), title: says.name, sub: [says.rankName, card?.center?.name].filter(Boolean).join("・"), pic: pic ? { src: pic, ratio: 1 } : null }];
    });
  },
};
