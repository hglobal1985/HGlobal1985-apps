/** 找課的十區：左邊的名稱和數量，右邊每一格封面。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type BigTile, type FindHead, type HeadKey, inOrder, isListed, isSuper, kindOf, twDay } from "../../shared.ts";
import { myFolders } from "../albums/book.ts";
import { type Brand, type Course, type Lesson, type Catalog, type CourseGate, type Series, brandPath, courseCover, coverOf, logoOf, pubUrl, seriesPath } from "../catalog/index.ts";
import { bookOf, centerCard, centersList, coursesOf } from "../centers/data.ts";
import { filesTotal } from "../depot/count.ts";
import { recipesOn } from "../recipes/data.ts";
import { UNSORTED } from "../studio/rules.ts";
import { albumMenu, cloudMenu, fileMenu, homeworkMenu, lately, mineMenu, recipeMenu, toMenu } from "./menu.ts";
import { type Tally, myFollows, tallyOf } from "./tally.ts";

/** 這一區自己的完整頁面（篩選、排序、上傳都在那裡）。課程、品牌、中心沒有另外一頁。 */
const OWN: Partial<Record<HeadKey, string>> = { mine: "/me/stage", albums: "/album", recipes: "/recipes", files: "/files", cloud: "/channel" };

/** 有東西可以看，或是還沒開始的活動，才放出來；空的卡只有能編的人看得到。 */
export const worth = (g: CourseGate, x: Course, today: string): boolean => x.items.length + x.full.length > 0 || (x.ends ?? x.starts ?? "") >= today || g.reach.staffs(x);
export const shown = (g: CourseGate, list: readonly Course[], today: string): Course[] => list.filter((x) => isListed(x) && g.course(x).see && worth(g, x, today));
/** 最近的一場：還沒到的挑最早的，都過了挑最晚的。 */
export function nearest(list: readonly Course[], today: string): string | null {
  const days = list.flatMap((x) => (x.starts ? [x.starts] : [])).sort();
  return days.find((d) => d >= today) ?? days.at(-1) ?? null;
}
const stuff = (list: readonly Course[]) => ({ lessons: new Set(list.flatMap((x) => x.learn.map((l) => l.id))).size, minutes: list.reduce((n, x) => n + x.minutes, 0) });

type Need = { g: CourseGate; today: string; tally: Tally; mine: ReadonlySet<string> };
const num = (n: Need, key: string) => ({ follows: n.tally.follows.get(key) ?? 0, views: n.tally.views.get(key) ?? 0, followed: n.mine.has(key) });
export function seriesTile(n: Need, s: Series, list: readonly Course[]): BigTile {
  const first = [...list].sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""))[0]!;
  return { kind: "series", id: s.id, path: seriesPath(s), title: s.title || s.name, pic: coverOf(s.art, null) ?? coverOf(first.art, null), logo: false, tint: first.tint, courses: list.length, ...stuff(list), on: nearest(list, n.today), ...num(n, `series:${s.id}`) };
}
export const courseTileBig = (n: Need, x: Course): BigTile => ({ kind: "course", id: x.id, path: x.path, title: x.title, pic: courseCover(x), logo: false, tint: x.tint, courses: 1, ...stuff([x]), on: x.starts, ...num(n, `course:${x.id}`) });
export const brandTile = (n: Need, b: Brand, list: readonly Course[]): BigTile => ({ kind: "brand", id: b.id, path: brandPath(b), title: b.name, pic: b.bg ? { src: pubUrl(b.bg, b.ver) } : logoOf(b), logo: !b.bg, tint: b.bgColor, courses: list.length, ...stuff(list), on: null, ...num(n, `brand:${b.id}`) });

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
/** 掛這個品牌的教材：整門課掛的，或那一個區塊掛的。 */
export const lessonsOfBrand = (cat: Catalog, g: CourseGate, b: Brand): Lesson[] => [...cat.lessons.values()].filter((l) => isListed(l.course) && (l.course.brands.includes(b) || l.block?.brands.includes(b)) && g.lesson(l).see);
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
  const [g, tally, mine] = await Promise.all([c.gate(), tallyOf(c), myFollows(c)]);
  return { g, today: twDay(c.ms), tally, mine };
}
/** 看得到的那幾區，照設定的順序；brief＝首頁的捷徑只要數字，不用封面。 */
export async function headsOf(c: Ctx, brief = false): Promise<FindHead[]> {
  const [cat, n, set, audience] = await Promise.all([c.catalog(), needOf(c), c.settings("heads"), c.settings("audience")]);
  const { list: order } = await c.settings("tiles");
  const { g, today } = n;
  const rule = audience[kindOf(c.viewer)];
  const all = isSuper(c.viewer);
  const list = shown(g, cat.list, today);
  const count = (l: readonly Course[]): number => stuff(l).lessons;
  const make = async (key: HeadKey): Promise<Omit<FindHead, "key" | "title"> | null> => {
    switch (key) {
      case "courses":
      case "amway": {
        const mine = list.filter((x) => x.head === key);
        return mine.length ? { count: count(mine), href: null, tiles: brief ? [] : inOrder(bandTiles(n, mine, all), order).map(toMenu) } : null;
      }
      case "brands": {
        const mine = list.filter((x) => x.head === "brands");
        const books = brandsOf(g, cat.brands.values(), list);
        // 品牌還沒有標誌、還沒選品牌的課也要找得到：放在品牌後面。
        const loose = mine.filter((x) => ![...books.values()].some((l) => l.includes(x)));
        // 寫教材數，和打開以後的一樣；門數會把「只有一段掛這個品牌」的課也算進去，裡外對不起來。
        const tiles = brief ? [] : [...[...books].map(([b, l]) => {
          const t = toMenu(brandTile(n, b, l));
          const inside = lessonsOfBrand(cat, g, b).length;
          return inside ? { ...t, note: `${inside} 個教材` } : t;
        }), ...bandTiles(n, loose, all).map(toMenu)];
        return mine.length || tiles.length ? { count: count(mine), href: null, tiles } : null;
      }
      case "centers": {
        const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
        const cards = units.map((u) => {
          const x = centerCard(book, cat, g, u);
          const l = shown(g, coursesOf(cat, u), today);
          // 還沒放封面照片的中心：用最近一門課的封面。
          const pic = x.covers[0] ?? lately(l).map((k) => courseCover(k)).find((p) => p) ?? null;
          return { kind: "center", id: x.id, path: x.path, title: x.name, pic, logo: false, tint: "", courses: l.length, ...stuff(l), on: nearest(l, today), ...num(n, `center:${x.id}`) } satisfies BigTile;
        });
        return { count: cards.reduce((s, x) => s + x.lessons, 0), href: null, tiles: brief ? [] : cards.map(toMenu) };
      }
      case "mine": {
        const on = (c.viewer && cat.speakers.get(c.viewer.id)) || [];
        const lessons = new Map(on.flatMap((p) => p.lessons.map((l) => [l.id, l] as const)));
        return lessons.size ? { count: lessons.size, href: OWN.mine!, tiles: brief ? [] : await mineMenu(c, [...lessons.values()]) } : null;
      }
      case "albums": return { count: (await myFolders(c)).reduce((s, f) => s + f.shots.length, 0), href: OWN.albums!, tiles: brief ? [] : await albumMenu(c) };
      case "recipes": return { href: OWN.recipes!, ...(brief ? { count: (await recipesOn(c)).length, tiles: [] } : await recipeMenu(c)) };
      case "files": return { count: await filesTotal(c), href: OWN.files!, tiles: brief ? [] : await fileMenu(c) };
      case "cloud": return { count: null, href: OWN.cloud!, tiles: brief ? [] : await cloudMenu(c) };
      // 別的網站：首頁的捷徑直接過去。
      case "homework": return { count: null, href: brief ? homeworkMenu()[0]!.path : null, tiles: brief ? [] : homeworkMenu() };
    }
  };
  const made = await Promise.all(set.list.filter((h) => rule.heads[h.key]).map(async (h) => ({ h, x: await make(h.key) })));
  return made.flatMap(({ h, x }) => (x ? [{ key: h.key, title: h.title, ...x }] : []));
}
