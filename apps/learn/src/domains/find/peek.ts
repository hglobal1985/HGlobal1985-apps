/** 找課的卡片按住先看一眼（最新三門），和每一區學過多少。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { rows } from "../../kernel/db.ts";
import { type FindMine, type FindPeek, type HeadKey, type PeekRow, clock, kindOf, twDay } from "../../shared.ts";
import { type Course, type CourseGate, courseCover, coverOf, lessonPic, secondsOf } from "../catalog/index.ts";
import { bookOf, centersList, coursesOf, nameOf } from "../centers/data.ts";
import { brandsOf, newestFirst, shown } from "./heads.ts";

const TOP = 3;
const day = (d: string | null): string => (d ? d.replaceAll("-", "/") : "");
const hours = (m: number): string => (m < 60 ? `${m} 分鐘` : `${Math.round(m / 6) / 10} 小時`);
const ofCourse = (g: CourseGate, x: Course): PeekRow => ({ path: x.path, title: x.title, pic: courseCover(x), tint: x.tint, note: x.minutes ? hours(x.minutes) : day(x.starts), lock: !g.course(x).open });

/** GET /find/peek?kind=series&id=… */
export async function peek(c: Ctx): Promise<FindPeek> {
  const [kind, id] = [c.q("kind"), c.q("id") ?? ""];
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const list = shown(g, cat.list, twDay(c.ms));
  const say = (title: string, all: readonly Course[]): FindPeek => ({ title, label: all.length > TOP ? "最新三門" : "裡面有", rows: newestFirst(all).slice(0, TOP).map((x) => ofCourse(g, x)) });
  if (kind === "series") {
    const mine = list.filter((x) => x.series?.id === id && !x.seriesHidden);
    return mine.length ? say(mine[0]!.series!.title || mine[0]!.series!.name, mine) : notFound("這個系列");
  }
  if (kind === "brand") {
    const [b, mine] = [...brandsOf(g, cat.brands.values(), list)].find(([x]) => x.id === id) ?? notFound("這個品牌");
    return say(b.name, mine);
  }
  if (kind === "center") {
    const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
    const u = units.find((x) => x.id === id) ?? notFound("這個中心");
    return say(nameOf(book, u), coursesOf(cat, u).filter((x) => list.includes(x)));
  }
  if (kind !== "course") return fail(400, "bad_peek", "請先選要看哪一張");
  const x = list.find((y) => y.id === id) ?? notFound("這門課");
  // 只有一門的卡：看裡面的教材，照課程頁的順序。
  const inside = (x.learn.length ? x.learn : x.items).filter((l) => g.lesson(l).see);
  const pic = coverOf(x.art, x.series?.art ?? null);
  return { title: x.title, label: inside.length > TOP ? "先看前三個" : "裡面有", rows: inside.slice(0, TOP).map((l) => ({ path: x.nos.get(l.id) ? `${x.path}?${x.nos.get(l.id)}` : x.path, title: l.title, pic: lessonPic(l) ?? pic, tint: x.tint, note: secondsOf(l) ? clock(secondsOf(l)) : day(l.on), lock: !g.lesson(l).open })) };
}

/** GET /find/mine：每一區看完幾成。同一段影片放在好幾門課裡，看完一次就都算。 */
export async function findMine(c: Ctx): Promise<FindMine> {
  const me = c.viewer?.id;
  if (!me) return { learned: {} };
  const [cat, g, audience, units, done] = await Promise.all([
    c.catalog(), c.gate(), c.settings("audience"), centersList(c),
    rows<{ play_id: string }>(c.watch, "SELECT play_id FROM watch WHERE member_id = ? AND done_at IS NOT NULL", me),
  ]);
  const had = new Set(done.map((r) => r.play_id));
  const list = new Set(shown(g, cat.list, twDay(c.ms)));
  const can = audience[kindOf(c.viewer)].heads;
  const at = (key: HeadKey): readonly Course[] => (key === "centers" ? units.flatMap((u) => coursesOf(cat, u)).filter((x) => list.has(x)) : [...list].filter((x) => x.head === key));
  const pct = (key: HeadKey): number => {
    const plays = new Set(at(key).flatMap((x) => x.learn.map((l) => l.play)));
    const n = [...plays].filter((p) => had.has(p)).length;
    // 看過一點點也看得到：不到一成的一半也寫 1%；還差一個不寫 100%。
    return !n ? 0 : n === plays.size ? 100 : Math.min(99, Math.max(1, Math.round((n / plays.size) * 100)));
  };
  return { learned: Object.fromEntries((["courses", "centers", "amway", "brands"] as const).filter((k) => can[k]).map((k) => [k, pct(k)])) };
}
