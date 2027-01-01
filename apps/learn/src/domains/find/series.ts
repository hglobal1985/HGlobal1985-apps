/** 系列頁：這個系列看得到的卡，照系列自己的設定排序和取名。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type ArtReel, type SeriesPage, dayText, isListed, twDay } from "../../shared.ts";
import { type Course, type Series, coverOf, courseCard, pubUrl, seriesPath } from "../catalog/index.ts";
import { artReel } from "../albums/art.ts";
import { bookOf } from "../centers/data.ts";
import { followOf } from "../social/follow.ts";
import { worth } from "./heads.ts";

/** 拿掉每一列都一樣的字（用「、」分開）；全部拿光就留原本的。 */
export function strip(name: string, words: string): string {
  const out = words.split(/[、,，]/).map((x) => x.trim()).filter(Boolean).reduce((t, w) => t.split(w).join(""), name).replace(/\s+/g, " ").trim();
  return out || name;
}
/** 同一個系列的順序：照日期（新的在上或舊的在上，沒日期的最後），或自己排的；同一天、都沒日期的照原本建立的先後（和舊網站一樣）。 */
export function seriesOrder(s: Series, list: readonly Course[]): Course[] {
  const day = (x: Course) => x.starts ?? "";
  const byDay = (up: boolean) => (a: Course, b: Course) => Number(!day(a)) - Number(!day(b)) || (up ? day(a).localeCompare(day(b)) : day(b).localeCompare(day(a)));
  if (s.sheetOrder !== "manual") return [...list].sort(byDay(s.sheetOrder === "asc"));
  return [...list].sort((a, b) => Number(a.pos <= 0) - Number(b.pos <= 0) || a.pos - b.pos || byDay(false)(a, b));
}
/** 系列的海報有兩張以上：封面一起輪播（系列頁、找課打開的那一格）。 */
export async function seriesReel(c: Ctx, s: Series): Promise<ArtReel | undefined> {
  const [book, { photoSec, reel }] = await Promise.all([bookOf(c), c.settings("album")]);
  return artReel(`s-${s.id}`, `/album/series/${s.id}`, s.title || s.name, s.art, coverOf(s.art, null), book.shapes, { sec: photoSec, ...reel });
}
/** 每一列寫什麼：第幾梯、年份、年月、日期，或課名。 */
export function rowNames(s: Series, all: readonly Course[]): (x: Course) => string {
  const nth = new Map([...all].filter((x) => x.kind === "course").sort((a, b) => (a.starts ?? "9999").localeCompare(b.starts ?? "9999")).map((x, i) => [x.id, i + 1]));
  return (x) => {
    if (s.sheetTitle === "name") return strip(x.title, s.sheetStrip);
    if (s.sheetTitle === "number" && nth.has(x.id)) return `第${nth.get(x.id)}梯`;
    if (!x.starts) return strip(x.title, s.sheetStrip);
    const [y, m] = [x.starts.slice(0, 4), Number(x.starts.slice(5, 7))];
    return s.sheetTitle === "year" ? `${y}年` : s.sheetTitle === "month" ? `${y}年${m}月` : dayText(x.starts);
  };
}
/** 系列頁會列出哪幾門課：管得到的人連藏起來的也看得到。 */
export const shownIn = (s: Series, g: Awaited<ReturnType<Ctx["gate"]>>, reach: Awaited<ReturnType<Ctx["reach"]>>, today: string): Course[] =>
  s.courses.filter((x) => isListed(x) && g.course(x).see && (reach.staffs(x) || (!x.seriesHidden && worth(g, x, today))));
/** GET /series/:id（編號或名稱都可以）。 */
export async function seriesPage(c: Ctx): Promise<SeriesPage> {
  const [cat, g, reach] = await Promise.all([c.catalog(), c.gate(), c.reach()]);
  const key = c.params.id!;
  const s = cat.series.get(key) ?? [...cat.series.values()].find((x) => x.name === key || x.title === key) ?? notFound("這個系列");
  const mine = s.courses.filter((x) => isListed(x) && g.course(x).see);
  const list = shownIn(s, g, reach, twDay(c.ms));
  if (!list.length && !reach.all) return fail(404, "closed", c.viewer ? "這個系列目前沒有可以給你看的課" : "登入以後才看得到這個系列"); // 系列還在：不可以說「已經移除」
  const { follow, views } = await followOf(c, c.viewer?.id ?? null, "series", s.id);
  const row = rowNames(s, mine);
  const first = seriesOrder(s, list)[0];
  const reel = await seriesReel(c, s);
  return {
    id: s.id, name: s.name, title: s.title || s.name, path: seriesPath(s),
    pic: coverOf(s.art, null) ?? (first ? coverOf(first.art, null) : null),
    edm: s.art.edm ? { src: pubUrl(s.art.edm, s.art.ver) } : null,
    ...(reel ? { reel } : {}), host: s.host?.name ?? "", follow, views,
    lessons: new Set(list.flatMap((x) => x.learn.map((l) => l.id))).size, minutes: list.reduce((n, x) => n + x.minutes, 0),
    courses: seriesOrder(s, list).map((x) => ({ ...courseCard(c, g, x), row: row(x), hidden: x.seriesHidden })),
    edit: reach.all,
  };
}
