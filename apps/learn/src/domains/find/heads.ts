/** 找課的每一區：左邊的名稱，右邊每一格封面。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type BigTile, type FindHead, HEAD_PAGE, type HeadKey, inOrder, isListed, isSuper, regionOf, twDay } from "../../shared.ts";
import { blockRows, myFolders } from "../albums/book.ts";
import { type Brand, type Course, type Lesson, type Catalog, type CourseGate, type Series, brandPath, courseCover, coverOf, logoOf, pubUrl, seriesPath } from "../catalog/index.ts";
import { bookOf, centerCard, centersList, coursesOf } from "../centers/data.ts";
import { filesTotal } from "../depot/count.ts";
import { UNSORTED } from "../studio/rules.ts";
import { albumMenu, albumPics, cloudMenu, fileMenu, lately, peopleMenu, recipeMenu, centerMenu, toMenu } from "./menu.ts";
import { type Tally, myFollows, tallyOf } from "./tally.ts";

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
/** 每一個教育中心的大卡：找課那一區、教育中心整頁共用。 */
export async function centerCards(c: Ctx, n: Need, cat: Catalog) {
  const { g, today } = n;
  const [book, units, shots] = await Promise.all([bookOf(c), centersList(c), blockRows(c)]);
  // 活動照片：這個中心主辦的課，打得開那個區塊的人才看得到（和相簿同一個判斷）。
  const shotsOf = (l: readonly Course[]) => {
    const ids = new Set(l.map((x) => x.id));
    return shots.filter((p) => {
      const k = cat.blocks.get(p.target_id);
      return !!k && ids.has(k.course.id) && isListed(k.course) && g.block(k).open;
    });
  };
  return units.map((u) => {
    const x = centerCard(book, cat, g, u);
    const l = shown(g, coursesOf(cat, u), today);
    // 還沒放封面照片的中心：用最近一門課的封面。
    const pic = x.covers[0] ?? lately(l).map((k) => courseCover(k)).find((p) => p) ?? null;
    const tile = { kind: "center", id: x.id, path: x.path, title: x.name, pic, logo: false, tint: "", courses: l.length, ...stuff(l), on: nearest(l, today), ...num(n, `center:${x.id}`) } satisfies BigTile;
    return { tile, pics: albumPics(book.covers[u.id] ?? [], shotsOf(coursesOf(cat, u))), mine: u.id === c.viewer?.center?.id, region: regionOf(book.info[u.id]?.address ?? "", x.name) };
  });
}
/** 找課的每一區，照設定的順序：有沒有登入、什麼身分，看到的都一樣（杜杜龍 2026-12-27），打不打得開到最後一層才看；相簿要後台打開才有。 */
export async function headsOf(c: Ctx): Promise<FindHead[]> {
  const [cat, n, set] = await Promise.all([c.catalog(), needOf(c), c.settings("heads")]);
  const { list: order } = await c.settings("tiles");
  const { g, today } = n;
  const all = isSuper(c.viewer);
  const list = shown(g, cat.list, today);
  const count = (l: readonly Course[]): number => stuff(l).lessons;
  const make = async (key: HeadKey): Promise<Pick<FindHead, "count" | "tiles"> | null> => {
    switch (key) {
      case "courses":
      case "amway": {
        const mine = list.filter((x) => x.head === key);
        return mine.length ? { count: count(mine), tiles: inOrder(bandTiles(n, mine, all), order).map(toMenu) } : null;
      }
      case "brands": {
        const mine = list.filter((x) => x.head === "brands");
        const books = brandsOf(g, cat.brands.values(), list);
        // 品牌還沒有標誌、還沒選品牌的課也要找得到：放在品牌後面。
        const loose = mine.filter((x) => ![...books.values()].some((l) => l.includes(x)));
        // 寫教材數，和打開以後的一樣；門數會把「只有一段掛這個品牌」的課也算進去，裡外對不起來。
        const tiles = [...[...books].map(([b, l]) => {
          const t = toMenu(brandTile(n, b, l));
          const inside = lessonsOfBrand(cat, g, b).length;
          return inside ? { ...t, note: `${inside} 個教材` } : t;
        }), ...bandTiles(n, loose, all).map(toMenu)];
        return mine.length || tiles.length ? { count: count(mine), tiles } : null;
      }
      case "centers": {
        const cards = await centerCards(c, n, cat);
        return { count: cards.reduce((s, x) => s + x.tile.lessons, 0), tiles: cards.map((x) => centerMenu(x.tile, x.pics, x.mine)) };
      }
      case "people": return { count: null, tiles: await peopleMenu(c, n.mine) };
      case "albums": return { count: (await myFolders(c)).reduce((s, f) => s + f.shots.length, 0), tiles: await albumMenu(c) };
      case "recipes": return recipeMenu(c);
      case "files": return { count: await filesTotal(c), tiles: await fileMenu(c) };
      case "cloud": return { count: null, tiles: await cloudMenu(c) };
    }
  };
  const on = (key: HeadKey): boolean => (key !== "albums" || set.albums) && (key !== "people" || c.knows(2));
  const made = await Promise.all(set.list.filter((h) => on(h.key)).map(async (h) => ({ h, x: await make(h.key) })));
  return made.flatMap(({ h, x }) => (x ? [{ key: h.key, title: h.title, href: HEAD_PAGE[h.key], ...x, ...(h.whole ? { tiles: x.tiles.map((t) => ({ ...t, whole: true as const })) } : {}) }] : []));
}
