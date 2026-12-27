/** GET /admin/reg-stats?months=12&unit=&series=：報名人數，依月份、中心、課程、系列、報名方式、星期幾、幾點。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { unitsList } from "../../kernel/org.ts";
import { type RegStats, centerTitle, iso, twDay, viaLabel } from "../../shared.ts";
import { groupOf } from "../catalog/where.ts";
import type { OrderRow } from "./data.ts";

type Row = Pick<OrderRow, "member_id" | "course_id" | "title" | "state" | "via" | "need" | "unit_id" | "unit_name" | "at">;
const H8 = 8 * 3600_000;
/** 同一種代號加起來；fresh＝第一次出現時的樣子。 */
function tally<T>(list: readonly Row[], key: (r: Row) => string, fresh: (r: Row) => T, add: (t: T, r: Row) => void): T[] {
  const m = new Map<string, T>();
  for (const r of list) {
    const k = key(r);
    let t = m.get(k);
    if (!t) m.set(k, (t = fresh(r)));
    add(t, r);
  }
  return [...m.values()];
}
export async function regStats(c: Ctx): Promise<RegStats> {
  const months = c.qn("months", 12, 1, 60);
  const now = new Date(c.ms + H8);
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1);
  const [cat, units, got] = await Promise.all([c.catalog(), unitsList(c), rows<Row>(c.db, "SELECT member_id, course_id, title, state, via, need, unit_id, unit_name, at FROM orders WHERE at >= ? ORDER BY at LIMIT 50000", iso(start - H8))]);
  const group = (r: Row) => groupOf(cat.courses.get(r.course_id));
  const [unit, series] = [c.q("unit"), c.q("series")];
  const list = got.filter((r) => (!unit || r.unit_id === unit) && (!series || group(r).key === series));
  const count = (f: (r: Row) => boolean) => list.filter(f).length;
  const big = <T extends { n: number }>(a: T[]): T[] => a.sort((x, y) => y.n - x.n);
  const at = (r: Row) => new Date(Date.parse(r.at) + H8);
  const byMonth = new Map(tally(list, (r) => twDay(Date.parse(r.at)).slice(0, 7), (r) => ({ month: twDay(Date.parse(r.at)).slice(0, 7), n: 0, ok: 0 }), (t, r) => void (t.n++, (t.ok += Number(r.state === "ok")))).map((t) => [t.month, t]));
  const weekdays = Array.from({ length: 7 }, () => 0);
  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of list) {
    weekdays[at(r).getUTCDay()]!++;
    hours[at(r).getUTCHours()]!++;
  }
  return {
    from: iso(start).slice(0, 10),
    total: { orders: list.length, people: new Set(list.map((r) => r.member_id)).size, ok: count((r) => r.state === "ok"), pending: count((r) => r.state === "pending"), back: count((r) => r.state === "back" || r.state === "out") },
    // 沒有人報名的月份也要有一格。
    months: Array.from({ length: months }, (_, i) => {
      const month = iso(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1 + i, 1)).slice(0, 7);
      return byMonth.get(month) ?? { month, n: 0, ok: 0 };
    }),
    units: big(
      tally(list, (r) => r.unit_id ?? r.unit_name, (r) => ({ id: r.unit_id, name: centerTitle(units.find((u) => u.id === r.unit_id)?.name ?? r.unit_name) || "沒有中心", n: 0, who: new Set<string>() }), (t, r) => void (t.n++, t.who.add(r.member_id))).map(({ who, ...t }) => ({ ...t, people: who.size })),
    ),
    courses: big(
      tally(list, (r) => r.course_id, (r) => ({ id: r.course_id, title: cat.courses.get(r.course_id)?.title ?? r.title, path: cat.courses.get(r.course_id)?.path ?? null, n: 0, ok: 0, pending: 0 }), (t, r) => void (t.n++, (t.ok += Number(r.state === "ok")), (t.pending += Number(r.state === "pending")))),
    ).slice(0, 100),
    series: big(tally(list, (r) => group(r).key, (r) => ({ id: group(r).key || null, name: group(r).name, n: 0 }), (t) => void t.n++)),
    ways: big(tally(list, (r) => viaLabel(r.via, r.need === 1), (r) => ({ label: viaLabel(r.via, r.need === 1), n: 0 }), (t) => void t.n++)),
    weekdays, hours,
  };
}
