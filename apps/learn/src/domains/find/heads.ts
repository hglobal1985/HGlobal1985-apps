/** 找課頁的標題列，和每一列展開後的大卡。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type BigTile, type FindHead, type HeadKey, inOrder, iso, isListed, isSuper, kindOf, type Pic, SITES, twDay } from "../../shared.ts";
import { myFolders } from "../albums/book.ts";
import { type Brand, type Course, type CourseGate, type Series, brandPath, courseCover, coverOf, logoOf, pubUrl, seriesPath } from "../catalog/index.ts";
import { bookOf, centerCard, centersList, coursesOf } from "../centers/data.ts";
import { filesTotal } from "../depot/count.ts";
import { recipesOn } from "../recipes/data.ts";
import { UNSORTED } from "../studio/rules.ts";
import { type Tally, myFollows, tallyOf } from "./tally.ts";

const DIRECT: Partial<Record<HeadKey, string>> = { mine: "/me/stage", albums: "/album", recipes: "/recipes", files: "/files", cloud: "/channel", homework: SITES.homework };

/** 有東西可以看，或是還沒開始的活動，才放出來；空的卡只有能編的人看得到。 */
export const worth = (g: CourseGate, x: Course, today: string): boolean => x.items.length + x.full.length > 0 || (x.ends ?? x.starts ?? "") >= today || g.reach.staffs(x);
export const shown = (g: CourseGate, list: readonly Course[], today: string): Course[] => list.filter((x) => isListed(x) && g.course(x).see && worth(g, x, today));
/** 最近的一場：還沒到的挑最早的，都過了挑最晚的。 */
export function nearest(list: readonly Course[], today: string): string | null {
  const days = list.flatMap((x) => (x.starts ? [x.starts] : [])).sort();
  return days.find((d) => d >= today) ?? days.at(-1) ?? null;
}
const stuff = (list: readonly Course[]) => ({ lessons: new Set(list.flatMap((x) => x.learn.map((l) => l.id))).size, minutes: list.reduce((n, x) => n + x.minutes, 0) });

type Need = { g: CourseGate; today: string; tally: Tally; mine: ReadonlySet<string>; /** 這個時間以後加進來的算新的；空白＝不標。 */ since: string };
/** 這個時間以後加進來的教材（舊網站搬來的教材沒有記時間，看那門課什麼時候建立）。 */
const freshOf = (list: readonly Course[], since: string): number => (since ? new Set(list.flatMap((x) => x.learn.filter((l) => (l.made || l.course.createdAt) >= since).map((l) => l.id))).size : 0);
const num = (n: Need, key: string, list: readonly Course[]) => ({
  follows: n.tally.follows.get(key) ?? 0, views: n.tally.views.get(key) ?? 0, followed: n.mine.has(key),
  fresh: freshOf(list, n.since), ...(n.g.viewer ? { seen: list.filter((x) => n.g.started.has(x.id)).length } : {}),
});
const madeDay = (x: Course): string => x.starts ?? x.createdAt.slice(0, 10);
/** 新的在前面；還沒到的活動也算新的。 */
export const newestFirst = (list: readonly Course[]): Course[] => [...list].sort((a, b) => madeDay(b).localeCompare(madeDay(a)) || b.no - a.no);
/** 抽屜上面露出來的三張封面：最新的、不重複。 */
export function peeksOf(list: readonly Course[]): Pic[] {
  const out = new Map<string, Pic>();
  for (const x of newestFirst(list)) {
    const pic = courseCover(x);
    if (pic && out.size < 3) out.set(pic.src, pic);
  }
  return [...out.values()];
}
export function seriesTile(n: Need, s: Series, list: readonly Course[]): BigTile {
  const first = [...list].sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""))[0]!;
  return { kind: "series", id: s.id, path: seriesPath(s), title: s.title || s.name, pic: coverOf(s.art, null) ?? coverOf(first.art, null), logo: false, tint: first.tint, courses: list.length, ...stuff(list), on: nearest(list, n.today), ...num(n, `series:${s.id}`, list) };
}
export const courseTileBig = (n: Need, x: Course): BigTile => ({ kind: "course", id: x.id, path: x.path, title: x.title, pic: courseCover(x), logo: false, tint: x.tint, courses: 1, ...stuff([x]), on: x.starts, ...num(n, `course:${x.id}`, [x]) });
export const brandTile = (n: Need, b: Brand, list: readonly Course[]): BigTile => ({ kind: "brand", id: b.id, path: brandPath(b), title: b.name, pic: b.bg ? { src: pubUrl(b.bg, b.ver) } : logoOf(b), logo: !b.bg, tint: b.bgColor, courses: list.length, ...stuff(list), on: null, ...num(n, `brand:${b.id}`, list) });

/** 同一列裡：系列有兩張以上的卡＝一張系列卡；只有一張就直接放那張卡；沒有系列的直接放。 */
export function bandTiles(n: Need, list: readonly Course[], all: boolean): BigTile[] {
  const groups = new Map<Series | Course, Course[]>();
  for (const x of list) {
    const s = x.series;
    if (s && !all && (s.name === UNSORTED || !s.showInAll)) continue;
    if (s && x.seriesHidden && !all) continue;
    const key = s ?? x;
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  return [...groups].map(([key, items]) => ("courses" in key && items.length > 1 ? seriesTile(n, key, items) : courseTileBig(n, items[0]!)));
}
/** 有標誌、裡面有看得到的內容的品牌。 */
export function brandsOf(g: CourseGate, brands: Iterable<Brand>, list: readonly Course[]): Map<Brand, Course[]> {
  const out = new Map<Brand, Course[]>();
  for (const b of [...brands].sort((a, z) => a.pos - z.pos)) {
    const mine = list.filter((x) => x.brands.includes(b) || x.blocks.some((k) => k.brands.includes(b)));
    if (b.logo && mine.length) out.set(b, mine);
  }
  return out;
}

export async function needOf(c: Ctx): Promise<Need> {
  const [g, tally, mine, { newDays }] = await Promise.all([c.gate(), tallyOf(c), myFollows(c), c.settings("heads")]);
  return { g, today: twDay(c.ms), tally, mine, since: newDays ? iso(c.ms - newDays * 86_400_000) : "" };
}
/** 看得到的標題列，照設定的順序；brief＝首頁的捷徑只要數字，不用大卡。 */
export async function headsOf(c: Ctx, brief = false): Promise<FindHead[]> {
  const [cat, n, set, audience] = await Promise.all([c.catalog(), needOf(c), c.settings("heads"), c.settings("audience")]);
  const { list: order } = await c.settings("tiles");
  const { g, today } = n;
  const rule = audience[kindOf(c.viewer)];
  const all = isSuper(c.viewer);
  const list = shown(g, cat.list, today);
  const count = (l: readonly Course[]): number => stuff(l).lessons;
  /** 首頁的捷徑不用露出封面。 */
  const extra = (l: readonly Course[]) => (brief ? {} : { fresh: freshOf(l, n.since), peeks: peeksOf(l) });
  const make = async (key: HeadKey): Promise<Omit<FindHead, "key" | "title"> | null> => {
    switch (key) {
      case "courses":
      case "amway": {
        const mine = list.filter((x) => x.head === key);
        return mine.length ? { count: count(mine), href: null, tiles: brief ? [] : inOrder(bandTiles(n, mine, all), order), ...extra(mine) } : null;
      }
      case "brands": {
        const mine = list.filter((x) => x.head === "brands");
        const tiles = brief ? [] : [...brandsOf(g, cat.brands.values(), list)].map(([b, l]) => brandTile(n, b, l));
        return mine.length || tiles.length ? { count: count(mine), href: null, tiles, ...extra(mine) } : null;
      }
      case "centers": {
        const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
        const at: Course[] = [];
        const cards = units.map((u) => {
          const x = centerCard(book, cat, g, u);
          const l = shown(g, coursesOf(cat, u), today);
          at.push(...l);
          return { kind: "center", id: x.id, path: x.path, title: x.name, pic: x.covers[0] ?? null, logo: false, tint: "", courses: l.length, ...stuff(l), on: nearest(l, today), ...num(n, `center:${x.id}`, l) } satisfies BigTile;
        });
        return { count: cards.reduce((s, x) => s + x.lessons, 0), href: null, tiles: brief ? [] : cards, ...extra([...new Set(at)]) };
      }
      case "mine": {
        const on = (c.viewer && cat.speakers.get(c.viewer.id)) || [];
        const lessons = new Set(on.flatMap((p) => p.lessons.map((l) => l.id)));
        return lessons.size ? { count: lessons.size, href: DIRECT.mine!, tiles: [] } : null;
      }
      case "albums": return { count: (await myFolders(c)).reduce((s, f) => s + f.shots.length, 0), href: DIRECT.albums!, tiles: [] };
      case "recipes": return { count: (await recipesOn(c)).length, href: DIRECT.recipes!, tiles: [] };
      case "files": return { count: await filesTotal(c), href: DIRECT.files!, tiles: [] };
      case "cloud":
      case "homework": return { count: null, href: DIRECT[key]!, tiles: [] };
    }
  };
  const made = await Promise.all(set.list.filter((h) => rule.heads[h.key]).map(async (h) => ({ h, x: await make(h.key) })));
  return made.flatMap(({ h, x }) => (x ? [{ key: h.key, title: h.title, ...x }] : []));
}
