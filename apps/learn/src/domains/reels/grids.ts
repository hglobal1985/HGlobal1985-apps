/**
 * 穿插在短影音中間的兩種四格：
 * ・課表與活動：第一格上下放兩個隨機中心的本月課表，另外三格是不同中心的活動海報（按了放大看）。
 * ・為你推薦：系列、課程、會員公開的清單，四張來自不同的專區、系列、中心。
 * 都從記憶體裡的資料挑，不花資料庫。
 */
import { type ReelInsert, type ReelRules, type Unit, blockedBy, shuffled, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type CourseGate, centerPath, courseTags, coverOf, pubUrl, seriesPath } from "../catalog/index.ts";
import type { Course, Series } from "../catalog/types.ts";
import { type CenterBook, bookOf, centersList, nameOf, postersOf } from "../centers/data.ts";
import { publicLists } from "../lists/public.ts";
import { zoneOf } from "./pool.ts";

export type Grid = ReelInsert & { kind: "grid" };
type Card = Grid["cards"][number];
const SIZED = "&w=960&r=3";
const listed = (c: Course): boolean => c.status === "published" && c.scope !== "link_login" && c.scope !== "link_guest";

// ───────────── 課表與活動 ─────────────
/** 海報的日期要在這個範圍：這個月往前 back 個月的 1 號，到往後 ahead 個月的月底（99＝以後的都可以）。 */
export function posterDays(back: number, ahead: number, ms: number): { ym: string; from: string; to: string } {
  const [y, m] = twDay(ms).split("-").map(Number) as [number, number];
  const day = (month: number, d: number) => new Date(Date.UTC(y, month, d)).toISOString().slice(0, 10);
  return { ym: twDay(ms).slice(0, 7), from: day(m - 1 - back, 1), to: ahead >= 99 ? "9999" : day(m + ahead, 0) };
}
export async function posterGrid(c: Ctx, g: CourseGate, s: Pick<ReelRules, "edmBack" | "edmAhead" | "edmUndated">, id: string, rand: () => number): Promise<Grid | null> {
  const [cat, book, units] = await Promise.all([c.catalog(), bookOf(c), centersList(c)]);
  const { ym, from, to } = posterDays(s.edmBack, s.edmAhead, c.ms);
  const months = shuffled(units.filter((u) => book.months[u.id]?.some((m) => m.ym === ym)), rand).slice(0, 2);
  const cards: Card[] = [];
  if (months[0]) {
    const pics = months.map((u) => monthOf(book, u, ym));
    cards.push({ key: `month:${months[0].id}`, title: months.map((u) => nameOf(book, u)).join("、"), sub: `${Number(ym.slice(5))} 月課表`, image: pics[0]!, image2: pics[1] ?? null, href: centerPath(cat, months[0].id), zoom: true });
  }
  // 四格要來自不同的中心，課表那一格的也算；湊不滿才用同一個中心的。
  const used = new Set(months.map((u) => u.id));
  const found = shuffled(units, rand).flatMap((u) =>
    shuffled(postersOf(book, cat, g, u), rand)
      .filter((p) => {
        const on = (p.course && cat.courses.get(p.course.id)?.ends) || p.on;
        return on ? on >= from && on <= to : s.edmUndated;
      })
      .map((p) => ({ u, p })),
  );
  const first = found.filter(({ u }) => !used.has(u.id) && used.add(u.id));
  for (const { u, p } of [...first, ...shuffled(found.filter((x) => !first.includes(x)), rand)].slice(0, 4 - cards.length))
    cards.push({ key: p.id, title: p.course?.title ?? nameOf(book, u), sub: p.on ? `${nameOf(book, u)} ${Number(p.on.slice(5, 7))}/${Number(p.on.slice(8))}` : nameOf(book, u), image: p.pic.src + SIZED, href: p.course?.path ?? centerPath(cat, u.id), zoom: true });
  return cards.length ? { kind: "grid", id, title: "本月課表與活動", cards } : null;
}
function monthOf(book: CenterBook, u: Unit, ym: string): string {
  const m = book.months[u.id]!.find((x) => x.ym === ym)!;
  return pubUrl(m.key, m.ver) + SIZED;
}

// ───────────── 為你推薦 ─────────────
type From = { zone: string; series: string; center: string };
type Idea = { card: Card; from: From | null };
const tall = (c: Course): string | null => (c.art.edm ? pubUrl(c.art.edm, c.art.ver) + SIZED : null);
const wide = (c: Course): string | null => {
  const p = coverOf(c.art, c.series?.art ?? null);
  return p && p.src + SIZED;
};
const fromOf = (c: Course): From => ({ zone: zoneOf(c), series: c.series?.id ?? "", center: c.hosts.find((h) => h.unit)?.unit ?? "" });

export async function pickGrid(c: Ctx, g: CourseGate, id: string, rand: () => number): Promise<Grid | null> {
  const [cat, topics, lists] = await Promise.all([c.catalog(), c.settings("topics"), publicLists(c)]);
  const kind = c.viewer?.kind ?? "outsider";
  const courses = cat.list.filter((x) => listed(x) && !blockedBy(topics, kind, courseTags(x)) && g.course(x).see);
  const series = shuffled([...new Set(courses.map((x) => x.series).filter((x): x is Series => !!x))], rand).slice(0, 6);
  const picks: Idea[][] = [
    series.map((s) => {
      const own = courses.filter((x) => x.series === s).sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""));
      // 格子是直的：有直式海報就先用海報。
      const image = (s.art.edm && pubUrl(s.art.edm, s.art.ver) + SIZED) || own.map(tall).find((x) => x) || own.map(wide).find((x) => x) || null;
      return { card: { key: `series:${s.id}`, title: s.title || s.name, sub: "系列", image, href: seriesPath(s) }, from: fromOf(own[0]!) };
    }),
    shuffled(courses, rand).slice(0, 12).map((x) => ({ card: { key: `course:${x.id}`, title: x.title, sub: x.kind === "list" ? "教材清單" : "課程", image: tall(x) ?? wide(x), href: x.path }, from: fromOf(x) })),
    shuffled(lists.filter((x) => x.owner !== c.viewer?.id), rand).slice(0, 4).map((x) => ({ card: { key: `list:${x.id}`, title: x.title, sub: x.name ? `${x.name}的我的最愛` : "我的最愛", image: x.image, href: x.path }, from: null })),
  ];
  const cards = fourOf([...picks.flatMap((p) => p.slice(0, 1)), ...shuffled(picks.flatMap((p) => p.slice(1)), rand)]);
  return cards.length ? { kind: "grid", id, title: "為你推薦", cards: shuffled(cards, rand) } : null;
}
/** 挑四張：專區、系列、中心都不重複；湊不滿先不管專區，再不管中心，最後都不管。 */
export function fourOf(list: readonly Idea[]): Card[] {
  for (const by of [["series", "center", "zone"], ["series", "center"], ["series"], []] as (keyof From)[][]) {
    const used = new Set<string>();
    const out = list.filter(({ from }) => {
      const mine = from ? by.flatMap((k) => (from[k] ? [`${k}:${from[k]}`] : [])) : [];
      if (mine.some((x) => used.has(x))) return false;
      mine.forEach((x) => used.add(x));
      return true;
    });
    if (out.length >= 4 || !by.length) return out.slice(0, 4).map((x) => x.card);
  }
  return [];
}
