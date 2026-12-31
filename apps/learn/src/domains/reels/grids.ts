/**
 * 穿插在短影音中間的四格：
 * ・課表與活動：第一格上下放兩個隨機中心的本月課表，另外三格是不同中心的活動海報（按了放大看）。
 * ・為你推薦：系列、課程，四張來自不同的專區、系列、中心；直的海報優先，不放影片清單（杜杜龍 2026-12-27）。
 * ・分類（營養、美容…、訂閱）：只放和那一類有關的活動海報，看的是海報上辨識出來的字（杜杜龍 2026-12-27）。
 * 都從記憶體裡的資料挑，不花資料庫。
 */
import { type ReelInsert, type ReelRules, type Unit, blockedBy, isListed, norm, shuffled, twDay, watchKindOf } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type CourseGate, centerPath, courseTags, coverOf, pubUrl, seriesPath } from "../catalog/index.ts";
import type { Art, Course, Series } from "../catalog/types.ts";
import { type CenterBook, bookOf, centersList, nameOf, eventOn, openPosters } from "../centers/data.ts";
import { zoneOf } from "./pool.ts";

export type Grid = ReelInsert & { kind: "grid" };
type Card = Grid["cards"][number];
const SIZED = "&w=960&r=3";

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
    shuffled(openPosters(book, cat, g, u), rand)
      .filter((p) => {
        const on = (p.course && cat.courses.get(p.course.id)?.ends) || eventOn(p);
        return on ? on >= from && on <= to : s.edmUndated;
      })
      .map((p) => ({ u, p })),
  );
  const first = found.filter(({ u }) => !used.has(u.id) && used.add(u.id));
  for (const { u, p } of [...first, ...shuffled(found.filter((x) => !first.includes(x)), rand)].slice(0, 4 - cards.length))
    cards.push({ key: p.id, title: p.course?.title ?? nameOf(book, u), sub: [nameOf(book, u), md(eventOn(p))].filter(Boolean).join(" "), image: p.pic.src + SIZED, href: p.course?.path ?? centerPath(cat, u.id), zoom: true });
  return cards.length ? { kind: "grid", id, title: "本月課表與活動", cards } : null;
}
/** 2026-12-05 → 12/5。 */
const md = (on: string | null): string => (on ? `${Number(on.slice(5, 7))}/${Number(on.slice(8))}` : "");
function monthOf(book: CenterBook, u: Unit, ym: string): string {
  const m = book.months[u.id]!.find((x) => x.ym === ym)!;
  return pubUrl(m.key, m.ver) + SIZED;
}

// ───────────── 分類：只放有關的海報 ─────────────
/** 一張海報：上面的字（含課名）、哪一門課、哪一個中心的。 */
export type Edm = { says: string; course?: Course; unit?: string };
/** 海報上的字、課名裡有這一類的任何一個詞。 */
export function saysAny(words: readonly string[]): (x: Edm) => boolean {
  const all = words.map(norm).filter(Boolean);
  return (x) => all.some((w) => norm(x.says).includes(w));
}
export async function edmGrid(c: Ctx, g: CourseGate, s: Pick<ReelRules, "edmBack" | "edmAhead" | "edmUndated">, id: string, rand: () => number, fit: (x: Edm) => boolean): Promise<Grid | null> {
  const [cat, book, units] = await Promise.all([c.catalog(), bookOf(c), centersList(c)]);
  const { from, to } = posterDays(s.edmBack, s.edmAhead, c.ms);
  const found: { card: Card; unit: string; tall: boolean }[] = [];
  for (const u of units)
    for (const p of openPosters(book, cat, g, u)) {
      const on = eventOn(p);
      if (p.course || !(on ? on >= from && on <= to : s.edmUndated) || !fit({ says: p.text, unit: u.id })) continue;
      found.push({ card: { key: p.id, title: nameOf(book, u), sub: ["活動", md(on)].filter(Boolean).join(" "), image: p.pic.src + SIZED, href: centerPath(cat, u.id), zoom: true }, unit: u.id, tall: (p.pic.ratio ?? 0) < WIDE });
    }
  for (const x of g.visible(cat.list.filter((x) => x.art.edm && isListed(x))))
    if (fit({ says: `${x.title}\n${book.texts[x.art.edm!] ?? ""}`, course: x }))
      found.push({ card: { key: `course:${x.id}`, title: x.title, sub: x.kind === "list" ? "教材清單" : "課程", image: edmSrc(x.art), href: x.path, zoom: true }, unit: x.id, tall: isTall(book, x.art) });
  // 直的先、不同中心的先；不夠四張才放其他的。
  const used = new Set<string>();
  const mixed = shuffled(found, rand).map((x) => ({ ...x, again: used.has(x.unit) || !used.add(x.unit) }));
  const cards = mixed.sort((a, b) => Number(b.tall) - Number(a.tall) || Number(a.again) - Number(b.again)).slice(0, 4).map((x) => x.card);
  return cards.length ? { kind: "grid", id, title: "活動海報", cards } : null;
}

// ───────────── 為你推薦 ─────────────
type From = { zone: string; series: string; center: string };
type Idea = { card: Card; from: From | null };
/** 寬÷高小於這個才算直的。 */
const WIDE = 0.95;
const edmSrc = (a: Art): string => pubUrl(a.edm!, a.ver) + SIZED;
const isTall = (book: CenterBook, a: Art): boolean => !!a.edm && (book.shapes[a.edm] ?? WIDE) < WIDE;
const fromOf = (c: Course): From => ({ zone: zoneOf(c), series: c.series?.id ?? "", center: c.hosts.find((h) => h.unit)?.unit ?? "" });

export async function pickGrid(c: Ctx, g: CourseGate, id: string, rand: () => number): Promise<Grid | null> {
  const [cat, topics, book] = await Promise.all([c.catalog(), c.settings("topics"), bookOf(c)]);
  const kind = watchKindOf(c.viewer);
  const listed = cat.list.filter(isListed);
  const newest = (s: Series) => listed.filter((x) => x.series === s).sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""));
  const tall = (list: readonly (Art | null | undefined)[]): string | null => {
    const a = list.find((x) => x && isTall(book, x));
    return a ? edmSrc(a) : null;
  };
  const wide = (a: Art, s: Art | null): string | null => {
    const p = coverOf(a, s);
    return p && p.src + SIZED;
  };
  // 影片清單只有自己放了直式海報才出現；不然封面就是一格影片的畫面。
  const courses = listed.filter((x) => (x.kind !== "list" || isTall(book, x.art)) && !blockedBy(topics, kind, courseTags(x)) && g.fits(x));
  const all = shuffled(
    [
      ...[...new Set(courses.map((x) => x.series).filter((x): x is Series => !!x))].map((s) => {
        const own = newest(s);
        const flat = own.map((x) => wide(x.art, s.art)).find((x) => x) ?? wide(s.art, null);
        return { series: true, image: tall([s.art, ...own.map((x) => x.art)]), flat, card: { key: `series:${s.id}`, title: s.title || s.name, sub: "系列", href: seriesPath(s) }, from: fromOf(own[0]!) };
      }),
      ...courses.map((x) => ({ series: false, image: tall([x.art, x.series?.art]), flat: wide(x.art, x.series?.art ?? null), card: { key: `course:${x.id}`, title: x.title, sub: x.kind === "list" ? "教材清單" : "課程", href: x.path }, from: fromOf(x) })),
    ],
    rand,
  );
  // 系列、課程輪流各先放一張。
  const turn = [all.find((x) => x.series && x.image), all.find((x) => !x.series && x.image), ...all].filter((x) => !!x);
  const upright = fourOf(unique(turn.map((x) => ({ card: { ...x.card, image: x.image }, from: x.from }))));
  // 直的湊不滿四張，才用橫的補；沒有圖的一律不放。
  const cards = upright.length >= 4 ? upright : fourOf(unique([...turn.filter((x) => x.image), ...turn.filter((x) => !x.image)].map((x) => ({ card: { ...x.card, image: x.image ?? x.flat }, from: x.from }))));
  return cards.length ? { kind: "grid", id, title: "為你推薦", cards: shuffled(cards, rand) } : null;
}
/** 有圖的、每一張圖只出現一次。 */
function unique(list: readonly Idea[]): Idea[] {
  const had = new Set<string | null>([null]);
  return list.filter((x) => !had.has(x.card.image) && !!had.add(x.card.image));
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
