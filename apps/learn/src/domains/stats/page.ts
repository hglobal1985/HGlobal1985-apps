/** 後台「全站統計」：這段時間來了多少人、做了什麼，和前一段時間比；幾點、用什麼、從哪裡來；課程庫多大。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { many, st } from "../../kernel/db.ts";
import { addDays, type Device, DEVICES, type MetricLine, type MetricKey, METRICS, PERIODS, type Period, type Source, type StatsPage, fillDays, isSource, twDay } from "../../shared.ts";
import { groupOf, seriesPath } from "../catalog/index.ts";
import type { Catalog } from "../catalog/types.ts";
import { type Num, KEYS, numbersOf } from "./numbers.ts";

export const periodOf = (v: string | null): Period => PERIODS.find((d) => String(d) === v) ?? 7;
/** 最下面「其他數字」：存在 stat_days 的代號、怎麼說。 */
const MORE: [key: string, label: string, unit: string][] = [
  ["x.open", "開通的課程", "人次"],
  ["x.lists", "會員自己做的清單", "個"],
  ["x.badges", "頒出去的徽章", "枚"],
  ["x.push", "開手機通知的會員", "人"],
  ["x.login", "登入中的會員", "人"],
  ["x.files", "雲端檔案", "個"],
  ["x.chat", "聊天室", "間"],
];
/** 看板上的一種數字，是資料庫裡哪幾種加起來的。 */
const FROM: Record<MetricKey, readonly string[]> = { people: ["members", "guests"], visits: ["visits"], views: ["views"], hours: ["secs"], done: ["done"], joined: ["joined"], orders: ["orders"], likes: ["likes"], follows: ["follows"], comments: ["comments"] };

/** GET /admin/stats?days=1|7|30|90、?self=1＝連杜杜龍自己的操作也算。 */
export async function statsPage(c: Ctx): Promise<StatsPage> {
  const days = periodOf(c.q("days"));
  const self = c.q("self") === "1";
  const today = twDay(c.ms);
  const from = addDays(today, 1 - days);
  const before = addDays(from, -days);
  // 今天的圖至少畫兩週，看得出平常是多少。
  const drawn = Math.max(days, 14);
  const oldest = [before, addDays(today, 1 - drawn)].sort()[0]!;
  const [cat, now, past, [people, hours, sources, countries, regulars, all, since]] = await Promise.all([
    c.catalog(),
    numbersOf(c, today, today, self),
    self ? numbersOf(c, oldest, addDays(today, -1), true) : null,
    many<[{ now: number; guest: number; n: number }, { device: string; hour: number; n: number }, { src: string; n: number }, { country: string; n: number }, { who: string; days: number }, Num, { day: string | null }]>(
      c.events,
      st(c.events, "SELECT day >= ?2 AS now, substr(who, 1, 2) = 'g:' AS guest, COUNT(DISTINCT who) AS n FROM views WHERE page = 'open' AND target_id = '' AND day >= ?1 AND self <= ?3 GROUP BY 1, 2", before, from, Number(self)),
      st(c.events, "SELECT device, hour, SUM(n) AS n FROM visits WHERE day >= ? AND self <= ? GROUP BY 1, 2", from, Number(self)),
      st(c.events, "SELECT src, SUM(n) AS n FROM visits WHERE day >= ? AND self <= ? GROUP BY 1 ORDER BY n DESC", from, Number(self)),
      st(c.events, "SELECT country, SUM(n) AS n FROM visits WHERE day >= ? AND self <= ? AND country <> '' GROUP BY 1 ORDER BY n DESC LIMIT 12", from, Number(self)),
      st(c.events, "SELECT who, COUNT(*) AS days FROM views WHERE page = 'open' AND target_id = '' AND day >= ? AND who NOT LIKE 'g:%' AND self <= ? GROUP BY who ORDER BY days DESC, MAX(last_at) DESC LIMIT 12", from, Number(self)),
      st(c.events, "SELECT k, day, n FROM stat_days WHERE k IN (SELECT value FROM json_each(?1)) AND (day = '' OR day >= ?2)", JSON.stringify([...KEYS, ...MORE.map(([k]) => k)]), oldest),
      st(c.events, "SELECT MIN(day) AS day FROM views WHERE page = 'open' AND target_id = ''"),
    ),
  ]);
  const has = new Map<string, number>();
  for (const x of [...(past ?? all.filter((x) => x.day)), ...now]) if (x.day !== today || now.includes(x)) has.set(`${x.k}:${x.day}`, x.n);
  const total = new Map(all.filter((x) => !x.day).map((x) => [x.k, x.n]));
  const head = (isNow: number, guest: number) => people.find((p) => p.now === isNow && p.guest === guest)?.n ?? 0;
  const first = since[0]?.day ?? null;
  const cards = regulars.length ? await c.roster.cards(regulars.map((r) => r.who)).catch(() => null) : null;
  return {
    days, today, since: first, members: head(1, 0), guests: head(1, 1),
    lines: METRICS.map((m) => lineOf(m.key, { has, total, days, today, drawn, before, first, was: head(0, 0) + head(0, 1), n: head(1, 0) + head(1, 1) })),
    hours: hoursOf(hours),
    sources: sources.flatMap((x) => (isSource(x.src) ? [{ key: x.src as Source, n: x.n }] : [])),
    countries: countries.map((x) => ({ key: x.country, n: x.n })),
    regulars: regulars.flatMap((r) => {
      const p = cards?.get(r.who);
      return p ? [{ id: p.id, name: p.name, avatar: p.avatar, sub: [p.rankName, p.center?.name].filter(Boolean).join("・"), path: p.code ? `/${p.code}` : `/person/${p.id}`, days: r.days }] : [];
    }),
    library: libraryOf(cat),
    more: MORE.flatMap(([k, label, unit]) => (total.has(k) ? [{ label, unit, n: total.get(k)! }] : [])),
  };
}
type Part = { has: ReadonlyMap<string, number>; total: ReadonlyMap<string, number>; days: number; today: string; drawn: number; before: string; first: string | null; n: number; was: number };
function lineOf(key: MetricKey, p: Part): MetricLine {
  const keys = FROM[key];
  const show = (n: number) => (key === "hours" ? Math.round((n / 3600) * 10) / 10 : n);
  const day = new Map<string, number>();
  for (const [k, n] of p.has) {
    const at = k.lastIndexOf(":");
    if (keys.includes(k.slice(0, at))) day.set(k.slice(at + 1), (day.get(k.slice(at + 1)) ?? 0) + n);
  }
  const sum = (from: string, n: number) => fillDays(day, addDays(from, n - 1), n).reduce((a, d) => a + d.n, 0);
  const from = addDays(p.today, 1 - p.days);
  // 前一段時間還沒開始記，就不要拿 0 來比。
  const known = !!p.first && p.first <= p.before;
  const had = keys.every((k) => p.total.has(k)) ? keys.reduce((a, k) => a + (p.total.get(k) ?? 0) + (p.has.get(`${k}:${p.today}`) ?? 0), 0) : null;
  return {
    key, n: key === "people" ? p.n : show(sum(from, p.days)), was: !known ? null : key === "people" ? p.was : show(sum(p.before, p.days)),
    all: key === "people" || key === "visits" || had === null ? null : show(had),
    days: fillDays(day, p.today, p.drawn).map((d) => ({ day: d.day, n: show(d.n) })),
  };
}
function hoursOf(list: readonly { device: string; hour: number; n: number }[]): StatsPage["hours"] {
  const out: StatsPage["hours"] = {};
  for (const x of list) {
    const key = (DEVICES as readonly string[]).includes(x.device) ? (x.device as Device) : "";
    const row = (out[key] ??= Array.from({ length: 24 }, () => 0));
    if (x.hour >= 0 && x.hour < 24) row[x.hour]! += x.n;
  }
  return out;
}
/** 課程庫現在多大（目錄裡就有，不用查資料庫）。 */
function libraryOf(cat: Catalog): StatsPage["library"] {
  const live = cat.list.filter((x) => x.status === "published");
  const hour = (min: number) => Math.round(min / 6) / 10;
  const by = new Map<string, StatsPage["library"]["bySeries"][number] & { min: number }>();
  for (const x of live) {
    const { key, name, series } = groupOf(x);
    const at = by.get(key) ?? { id: key, name, path: series ? seriesPath(series) : "", courses: 0, lessons: 0, hours: 0, min: 0 };
    by.set(at.id, { ...at, courses: at.courses + 1, lessons: at.lessons + x.learn.length, min: at.min + x.minutes });
  }
  const sum = (f: (x: (typeof live)[number]) => number) => live.reduce((a, x) => a + f(x), 0);
  return {
    courses: live.length, lessons: sum((x) => x.learn.length), hours: Math.round(sum((x) => x.minutes) / 60), series: [...by.values()].filter((s) => s.path).length,
    centers: new Set(live.flatMap((x) => x.hosts.flatMap((h) => (h.unit ? [h.unit] : [])))).size,
    draft: cat.list.filter((x) => x.status === "draft").length, archived: cat.list.filter((x) => x.status === "archived").length,
    bySeries: [...by.values()].sort((a, b) => b.min - a.min).map(({ min, ...x }) => ({ ...x, hours: hour(min) })),
  };
}
