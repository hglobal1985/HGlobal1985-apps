/**
 * 對帳（杜杜龍 2026-12-06 通知重新規劃第 2 階段，第 4 題 B：各中心窗口各自收款）：
 * 列出期間內「已確認收款並開通」的付費報名，依收款人、收款方式小計；可批次標記已對帳、匯出 Excel（CSV）。
 * 看得到的範圍與「報名審核」相同（總部全部、會長自己中心、審核群組與課程指定的審核人員各自的範圍）。
 * 只做對帳，不在網站內收款（不串第三方金流）。
 */
import type { Order, ReconcileReport, ReconcileRow, ReconcileSum } from "../contract.ts";
import { centerKey } from "../central.ts";
import { type Ctx, audit, fail, iso, requireMember } from "./base.ts";
import { ORDER_SELECT, PAID_METHOD_LABEL, type OrderRow, hasScope, hydrateOrders, paymentText, reviewScope, scopeSql, withPayments } from "./orders.ts";
import { csvCell } from "./series.ts";

const LIMIT = 3000;
/** 台灣日期（YYYY-MM-DD）。 */
const twDay = (t = Date.now()) => new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);

async function reconcileOrders(ctx: Ctx): Promise<{ orders: Order[]; from: string; to: string }> {
  const s = requireMember(ctx);
  const scope = await reviewScope(ctx, s);
  if (!hasScope(scope)) fail(403, "forbidden", "需要審核權限");
  const q = ctx.url.searchParams;
  const day = (v: string | null, d: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);
  const today = twDay();
  const from = day(q.get("from"), `${today.slice(0, 8)}01`);
  const to = day(q.get("to"), today);
  if (from > to) fail(400, "invalid_range", "開始日期不能晚於結束日期");
  const start = new Date(`${from}T00:00:00+08:00`).toISOString();
  const end = new Date(new Date(`${to}T00:00:00+08:00`).getTime() + 86400000).toISOString();
  const w = scopeSql(scope);
  const conds = [w.sql, "o.status = 'opened'", "o.total_twd > 0", "o.pay_method IN ('cash', 'transfer', 'online')", "o.paid_at >= ?", "o.paid_at < ?"];
  const args: unknown[] = [...w.args, start, end];
  const state = q.get("state");
  if (state === "open") conds.push("o.reconciled_at IS NULL");
  else if (state === "done") conds.push("o.reconciled_at IS NOT NULL");
  const center = (q.get("center") ?? "").trim();
  if (center && center !== "all") {
    conds.push("o.center_key = ?");
    args.push(centerKey(center));
  }
  const { results } = await ctx.db.prepare(`${ORDER_SELECT} WHERE ${conds.join(" AND ")} ORDER BY o.paid_at DESC LIMIT ${LIMIT}`).bind(...args).all<OrderRow>();
  return { orders: await withPayments(ctx.db, await hydrateOrders(ctx.db, results)), from, to };
}

const rowOf = (o: Order): ReconcileRow => ({
  id: o.id,
  memberName: o.memberName,
  legalName: o.legalName ?? null,
  centerLabel: o.centerLabel,
  title: o.items.map((i) => i.title).join("、"),
  totalTwd: o.totalTwd,
  paidTwd: o.paidTwd ?? o.totalTwd,
  payMethod: o.payMethod ? (PAID_METHOD_LABEL[o.payMethod] ?? o.payMethod) : "",
  collector: o.collectorName || "（未記錄）",
  paidAt: o.reviewedAt,
  reconciledAt: o.reconciledAt ?? null,
  report: paymentText(o.payments?.at(-1)),
});

function sums(rows: ReconcileRow[], keyOf: (r: ReconcileRow) => string): ReconcileSum[] {
  const map = new Map<string, ReconcileSum>();
  for (const r of rows) {
    const k = keyOf(r);
    const x = map.get(k) ?? { key: k, count: 0, amount: 0, open: 0, openAmount: 0 };
    x.count++;
    x.amount += r.paidTwd;
    if (!r.reconciledAt) {
      x.open++;
      x.openAmount += r.paidTwd;
    }
    map.set(k, x);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key));
}

export async function reconcileReport(ctx: Ctx): Promise<ReconcileReport> {
  const { orders } = await reconcileOrders(ctx);
  const rows = orders.map(rowOf);
  return { rows, byCollector: sums(rows, (r) => r.collector), byMethod: sums(rows, (r) => r.payMethod), total: sums(rows, () => "合計")[0] ?? { key: "合計", count: 0, amount: 0, open: 0, openAmount: 0 }, truncated: rows.length >= LIMIT };
}

/** 批次標記已對帳／取消對帳（只改得到自己審核範圍內、已開通的報名）。 */
export async function reconcileMark(ctx: Ctx, body: Record<string, unknown>): Promise<{ changed: number }> {
  const s = requireMember(ctx);
  const scope = await reviewScope(ctx, s);
  if (!hasScope(scope)) fail(403, "forbidden", "需要審核權限");
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string" && /^[\w-]{1,80}$/.test(x)))] : [];
  if (!ids.length) fail(400, "ids_required", "請先勾選要對帳的報名");
  if (ids.length > 500) fail(400, "too_many", "一次最多 500 筆");
  const done = body.done !== false;
  const w = scopeSql(scope);
  const now = iso();
  let changed = 0;
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    const r = await ctx.db
      .prepare(
        `UPDATE orders SET reconciled_at = ?, reconciled_by_sub = ? WHERE id IN (SELECT o.id FROM orders o WHERE o.id IN (${part.map(() => "?").join(",")}) AND o.status = 'opened' AND ${w.sql}) AND ${done ? "reconciled_at IS NULL" : "reconciled_at IS NOT NULL"}`,
      )
      .bind(done ? now : null, done ? s.sub : null, ...part, ...w.args)
      .run();
    changed += r.meta?.changes ?? 0;
  }
  await audit(ctx.db, s.sub, done ? "order.reconcile" : "order.unreconcile", "order", "batch", String(changed)).run();
  return { changed };
}

/** 對帳報表 CSV（Excel 可直接開）：明細，最後附收款人、收款方式小計。 */
export async function reconcileCsv(ctx: Ctx): Promise<Response> {
  const { orders, from, to } = await reconcileOrders(ctx);
  const rows = orders.map(rowOf);
  const t = (v: string | null) => (v ? new Date(Date.parse(v) + 8 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ") : "");
  const lines: unknown[][] = [
    ["收款日期", "報名編號", "姓名", "真實姓名（對帳）", "中心", "課程", "應繳", "實收", "收款方式", "收款人", "學員回報", "已對帳"],
    ...rows.map((r) => [t(r.paidAt), r.id, r.memberName, r.legalName ?? "", r.centerLabel, r.title, r.totalTwd, r.paidTwd, r.payMethod, r.collector, r.report, r.reconciledAt ? t(r.reconciledAt) : "未對帳"]),
    [],
    ["收款人小計", "筆數", "實收合計", "未對帳筆數", "未對帳金額"],
    ...sums(rows, (r) => r.collector).map((x) => [x.key, x.count, x.amount, x.open, x.openAmount]),
    [],
    ["收款方式小計", "筆數", "實收合計", "未對帳筆數", "未對帳金額"],
    ...sums(rows, (r) => r.payMethod).map((x) => [x.key, x.count, x.amount, x.open, x.openAmount]),
  ];
  await audit(ctx.db, ctx.session!.sub, "order.export", "report", "reconcile", String(rows.length)).run();
  return new Response("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="reconcile-${from}-${to}.csv"`, "cache-control": "no-store" },
  });
}
