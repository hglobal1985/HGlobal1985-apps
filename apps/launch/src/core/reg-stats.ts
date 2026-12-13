/**
 * 報名人數統計（杜杜龍 2026-12-13：取代「報名與營收報表」，所有課程總覽，大量用統計圖表呈現）。
 * 只算人數，不算任何金額；資料都來自本站的報名紀錄（orders、order_items）與課程（courses）。
 */
import type { RegStats } from "../contract.ts";
import type { Ctx } from "./base.ts";

export async function regStats(ctx: Ctx): Promise<RegStats> {
  const db = ctx.db;
  const since = new Date(Date.now() - 365 * 86400_000).toISOString();
  const tw = "strftime('%Y-%m', datetime(o.created_at, '+8 hours'))";
  const [tot, month, status, center, course, series, weekday, hour, kind] = await db.batch([
    db.prepare("SELECT COUNT(*) AS orders, COUNT(DISTINCT member_sub) AS members, SUM(status = 'opened') AS opened, SUM(status = 'pending') AS pending, SUM(status = 'rejected') AS rejected, SUM(needs_review = 1) AS reviewed FROM orders"),
    db.prepare(`SELECT ${tw} AS k, COUNT(*) AS n, SUM(o.status = 'opened') AS opened FROM orders o WHERE o.created_at >= ? GROUP BY k ORDER BY k`).bind(since),
    db.prepare("SELECT status AS k, COUNT(*) AS n FROM orders GROUP BY status"),
    db.prepare("SELECT COALESCE(NULLIF(center_label, ''), '（沒有中心）') AS k, COUNT(*) AS n, COUNT(DISTINCT member_sub) AS members FROM orders GROUP BY k ORDER BY n DESC LIMIT 30"),
    db.prepare("SELECT i.course_id AS id, MAX(c.title) AS k, MAX(c.series) AS series, COUNT(*) AS n, SUM(o.status = 'opened') AS opened, SUM(o.status = 'pending') AS pending FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN courses c ON c.id = i.course_id GROUP BY i.course_id ORDER BY n DESC LIMIT 30"),
    db.prepare("SELECT COALESCE(NULLIF(c.series, ''), '（不屬於系列）') AS k, COUNT(*) AS n FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN courses c ON c.id = i.course_id GROUP BY k ORDER BY n DESC LIMIT 15"),
    db.prepare("SELECT CAST(strftime('%w', datetime(created_at, '+8 hours')) AS INTEGER) AS k, COUNT(*) AS n FROM orders GROUP BY k"),
    db.prepare("SELECT CAST(strftime('%H', datetime(created_at, '+8 hours')) AS INTEGER) AS k, COUNT(*) AS n FROM orders GROUP BY k"),
    db.prepare("SELECT CASE WHEN join_method = 'invite_request' THEN '指定邀請制申請' WHEN join_method <> '' THEN '邀請碼加入' WHEN needs_review = 1 THEN '原價課程（要審核）' ELSE '免費課程（自動通過）' END AS k, COUNT(*) AS n FROM orders GROUP BY k ORDER BY n DESC"),
  ]);
  type KN = { k: string; n: number };
  const t = (tot.results[0] ?? {}) as Record<string, number | null>;
  const num = (v: unknown) => Number(v ?? 0);
  const STATUS: Record<string, string> = { opened: "已開通", pending: "審核中", rejected: "未通過" };
  // 最近 12 個月補滿（沒有報名的月份也要有一格 0）
  const months: { month: string; n: number; opened: number }[] = [];
  const got = new Map((month.results as { k: string; n: number; opened: number }[]).map((r) => [r.k, r]));
  const now = new Date(Date.now() + 8 * 3600_000);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const k = d.toISOString().slice(0, 7);
    months.push({ month: k, n: num(got.get(k)?.n), opened: num(got.get(k)?.opened) });
  }
  const wd = new Map((weekday.results as KN[]).map((r) => [Number(r.k), num(r.n)]));
  const hr = new Map((hour.results as KN[]).map((r) => [Number(r.k), num(r.n)]));
  return {
    totals: { orders: num(t.orders), members: num(t.members), opened: num(t.opened), pending: num(t.pending), rejected: num(t.rejected), reviewed: num(t.reviewed) },
    months,
    status: (status.results as KN[]).map((r) => ({ label: STATUS[r.k] ?? r.k, n: num(r.n) })),
    kinds: (kind.results as KN[]).map((r) => ({ label: r.k, n: num(r.n) })),
    centers: (center.results as (KN & { members: number })[]).map((r) => ({ label: r.k, n: num(r.n), members: num(r.members) })),
    courses: (course.results as { id: string; k: string | null; series: string | null; n: number; opened: number; pending: number }[]).map((r) => ({ id: r.id, title: r.k ?? "（已刪除的課程）", series: r.series ?? "", n: num(r.n), opened: num(r.opened), pending: num(r.pending) })),
    series: (series.results as KN[]).map((r) => ({ label: r.k, n: num(r.n) })),
    weekdays: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, n: wd.get(d) ?? 0 })),
    hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, n: hr.get(h) ?? 0 })),
  };
}
