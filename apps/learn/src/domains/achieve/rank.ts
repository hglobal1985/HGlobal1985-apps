/** 排行榜和中心的樹：比學習時數。十分鐘更新一次就夠，不用每個人打開都重算一遍。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { type Card, GROVE_HOURS, type HomeGrove, RANK_SPANS, type RankBoard, type RankMe, type RankPage, type RankRow, type RankSpan, addDays, ranked, treeStage, twDay, weekStart } from "../../shared.ts";
import { centerPath } from "../catalog/index.ts";
import { bookOf, centersList, coverPics, nameOf } from "../centers/data.ts";

const TEN = 600_000;
/** 全部會員的名片（名次要照現在的中心、名字）；暫存十分鐘，一次五百位。 */
export async function peopleBook(b: Base): Promise<Map<string, Card>> {
  const had = b.mem.note<Map<string, Card>>("people.book");
  if (had) return had;
  const out = new Map<string, Card>();
  for (let after: string | null = null, n = 0; n < 40; n++) {
    const page: { cards: Card[]; next: string | null } = await b.roster.filter({ limit: 500, after });
    for (const x of page.cards) if (x.registered && x.state === "ok") out.set(x.id, x);
    if (!page.next) break;
    after = page.next;
  }
  b.mem.keep("people.book", out, TEN);
  return out;
}
type Sum = { id: string; unit: string; seconds: number };
/** 這段期間每個人學習幾秒；unit＝學習當天的中心（累計的照現在的中心）。 */
export async function sums(b: Base, span: RankSpan, from: string): Promise<Sum[]> {
  const key = `rank:${span}:${from}`;
  const had = b.mem.note<Sum[]>(key);
  if (had) return had;
  const list =
    span === "all"
      ? await rows<Sum>(b.watch, "SELECT member_id AS id, '' AS unit, seconds FROM learn_totals WHERE seconds > 0")
      : await rows<Sum>(b.watch, "SELECT member_id AS id, unit_id AS unit, SUM(seconds) AS seconds FROM watch_days WHERE day >= ? GROUP BY member_id, unit_id", from);
  b.mem.keep(key, list, TEN);
  return list;
}
export const spanFrom = (span: RankSpan, today: string): string => (span === "week" ? weekStart(today) : span === "month" ? `${today.slice(0, 7)}-01` : "");
export const addUp = (list: readonly { key: string; seconds: number }[]): { id: string; seconds: number }[] => {
  const by = new Map<string, number>();
  for (const x of list) if (x.key) by.set(x.key, (by.get(x.key) ?? 0) + x.seconds);
  return [...by].map(([id, seconds]) => ({ id, seconds }));
};
/** 前幾名加上我自己的位置。 */
function board(list: readonly { id: string; seconds: number }[], top: number, me: string | null, row: (id: string) => Omit<RankRow, "place" | "id" | "seconds" | "me">): RankBoard {
  const all = ranked(list);
  const at = all.findIndex((x) => x.id === me);
  const mine = all[at];
  // 前一名：名次比我前面、時數最接近的那一位（同名次的不算）。
  const ahead = mine && all.slice(0, at).reverse().find((x) => x.seconds > mine.seconds);
  const pos: RankMe = mine ? { place: mine.place, seconds: mine.seconds, gap: ahead ? ahead.seconds - mine.seconds : 0 } : null;
  return { rows: all.slice(0, top).map((x) => ({ place: x.place, id: x.id, seconds: x.seconds, me: x.id === me, ...row(x.id) })), me: pos, total: all.length };
}

/** GET /rank?span=week|month|all */
export async function rankPage(c: Ctx): Promise<RankPage> {
  const asked = c.q("span") ?? "";
  const span: RankSpan = asked in RANK_SPANS ? (asked as RankSpan) : "week";
  const from = spanFrom(span, twDay(c.ms));
  const set = await c.settings("rank");
  const none: RankBoard = { rows: [], me: null, total: 0 };
  const center = c.me.center;
  if (!set.on) return { on: false, span, from, center, minPeople: set.minPeople, people: { mine: null, all: none }, centers: { total: none, avg: none } };
  const [list, people, cat, book, units] = await Promise.all([sums(c, span, from), peopleBook(c), c.catalog(), bookOf(c), centersList(c)]);
  const mine = addUp(list.map((x) => ({ key: people.has(x.id) ? x.id : "", seconds: x.seconds })));
  const person = (id: string) => {
    const x = people.get(id)!;
    return { name: x.name, sub: [x.rankName, x.center?.name].filter(Boolean).join("・"), pic: x.avatar, path: x.code ? `/${x.code}` : null };
  };
  const size = new Map<string, number>();
  for (const x of people.values()) if (x.center) size.set(x.center.id, (size.get(x.center.id) ?? 0) + 1);
  const real = new Map(units.filter((u) => u.kind === "center").map((u) => [u.id, u]));
  const byUnit = addUp(list.map((x) => ({ key: x.unit || (people.get(x.id)?.center?.id ?? ""), seconds: x.seconds }))).filter((x) => real.has(x.id));
  const unit = (id: string) => ({ name: nameOf(book, real.get(id)!), sub: `${size.get(id) ?? 0} 位夥伴`, pic: coverPics(book, id)[0]?.src ?? null, path: centerPath(cat, id) });
  const avg = byUnit.filter((x) => (size.get(x.id) ?? 0) >= set.minPeople).map((x) => ({ id: x.id, seconds: Math.round(x.seconds / size.get(x.id)!) }));
  return {
    on: true, span, from, center, minPeople: set.minPeople,
    people: { mine: center ? board(mine.filter((x) => people.get(x.id)?.center?.id === center.id), set.top, c.me.id, person) : null, all: board(mine, set.top, c.me.id, person) },
    centers: { total: board(byUnit, set.top, center?.id ?? null, unit), avg: board(avg, set.top, center?.id ?? null, unit) },
  };
}

/** 首頁「我們中心的樹」：這個月大家一起看了多久。 */
export async function groveOf(c: Ctx): Promise<HomeGrove | null> {
  const id = c.viewer?.center?.id;
  if (!id) return null;
  const [list, cat, book, units, past] = await Promise.all([sums(c, "month", spanFrom("month", twDay(c.ms))), c.catalog(), bookOf(c), centersList(c), rows<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM grove_months WHERE unit_id = ? AND seconds >= ?", id, GROVE_HOURS.at(-1)! * 3600)]);
  const u = units.find((x) => x.id === id);
  if (!u) return null;
  const mine = list.filter((x) => x.unit === id);
  const seconds = mine.reduce((n, x) => n + x.seconds, 0);
  const stage = treeStage(seconds, GROVE_HOURS);
  return { unit: id, name: nameOf(book, u), path: centerPath(cat, id), seconds, people: new Set(mine.map((x) => x.id)).size, stage, next: Math.max(0, (GROVE_HOURS[stage + 1] ?? 0) * 3600 - seconds), grown: past[0]?.n ?? 0 };
}
/** 每月初把上個月結算好存起來；重做也只會寫一次。 */
export async function closeMonth(j: Job): Promise<void> {
  const today = twDay(j.ms);
  if (Number(today.slice(8)) > 5) return;
  const first = `${today.slice(0, 7)}-01`;
  const ym = addDays(first, -1).slice(0, 7);
  const [had] = await rows(j.db, "SELECT 1 AS y FROM grove_months WHERE ym = ? LIMIT 1", ym);
  if (had) return;
  const list = await rows<{ unit: string; seconds: number; people: number }>(j.watch, "SELECT unit_id AS unit, SUM(seconds) AS seconds, COUNT(DISTINCT member_id) AS people FROM watch_days WHERE day >= ? AND day < ? AND unit_id <> '' GROUP BY unit_id", `${ym}-01`, first);
  await write(j.db, list.map((x) => st(j.db, "INSERT OR IGNORE INTO grove_months (unit_id, ym, seconds, people) VALUES (?, ?, ?, ?)", x.unit, ym, x.seconds, x.people)));
}
