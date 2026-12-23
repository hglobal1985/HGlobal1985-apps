/** 行動大學 API 共用核心：報名與審核、報名名單（杜杜龍 2026-11-27 從 api-core.ts 依功能拆出；api-core.ts 會全部轉出，舊的 import 不用改）。 */
import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
import type { Roster, RosterRow, Subscribers, Order, PaymentMethodKey, PaymentReport, MyTasks, NoticeType, ReviewLogItem } from "../contract.ts";
import { applicantLabel } from "../contract/achievements.ts";
import { lastUplineError, lookupAvatar, lookupLegalNames, lookupUplines, prefetchMemberFields } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { type Ctx, type Session, adminSubs, audit, fail, iso, notify, notifyEach, presidentSubs, requireMember } from "./base.ts";
import { courseCan, rightsOf } from "./course-admin.ts";
import { ruleReviewerSubs, ruleScope } from "./reviewer-rules.ts";
import { csvCell, dutyOf } from "./series.ts";

// ---------- 報名與審核 ----------

export type OrderRow = {
  id: string;
  member_sub: string;
  status: Order["status"];
  total_twd: number;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  member_name_snapshot: string;
  legal_name: string;
  pay_ref: string;
  center_key: string | null;
  center_label: string;
  hglobal: number;
  deferred: number;
  paid_twd: number | null;
  pay_method: Order["payMethod"];
  join_method: Order["joinMethod"];
  revoked_at: string | null;
  collector_name: string;
  reconciled_at: string | null;
  needs_review?: number;
};
export const ORDER_SELECT = "SELECT o.id, o.member_sub, o.status, o.total_twd, o.reject_reason, o.created_at, o.reviewed_at, o.member_name_snapshot, o.legal_name, o.pay_ref, o.center_key, o.center_label, o.hglobal, o.deferred, o.paid_twd, o.pay_method, o.join_method, o.revoked_at, o.collector_name, o.reconciled_at, o.needs_review FROM orders o";

export async function hydrateOrders(db: D1Database, rows: OrderRow[]): Promise<Order[]> {
  if (!rows.length) return [];
  const { results } = await db
    .prepare(`SELECT i.order_id, i.course_id, i.title_snapshot, i.price_twd, c.series, c.event_start, c.event_end, c.location, c.location_none, c.is_online FROM order_items i LEFT JOIN courses c ON c.id = i.course_id WHERE i.order_id IN (${rows.map(() => "?").join(",")})`)
    .bind(...rows.map((r) => r.id))
    .all<{ order_id: string; course_id: string; title_snapshot: string; price_twd: number; series: string | null; event_start: string | null; event_end: string | null; location: string | null; location_none: number | null; is_online: number | null }>();
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    revoked: !!r.revoked_at,
    totalTwd: r.total_twd,
    paidTwd: r.paid_twd,
    payMethod: r.pay_method,
    joinMethod: r.join_method ?? "",
    rejectReason: r.reject_reason,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at,
    memberName: r.member_name_snapshot,
    legalName: r.legal_name || null,
    payRef: r.pay_ref || null,
    memberSub: r.member_sub,
    centerLabel: r.center_label,
    hglobal: r.hglobal === 1,
    collectorName: r.collector_name ?? "",
    reconciledAt: r.reconciled_at ?? null,
    items: results
      .filter((i) => i.order_id === r.id)
      .map((i) => ({
        courseId: i.course_id,
        title: i.title_snapshot,
        priceTwd: i.price_twd,
        series: i.series ?? "",
        eventStart: i.event_start,
        eventEnd: i.event_end,
        place: i.is_online === 1 ? "線上課程" : i.location_none === 1 || !i.location ? null : i.location,
      })),
  }));
}

/**
 * 這位登入者的審核範圍：all＝全站（超級管理員、秘書）；center＝會長的中心；groups＝所屬審核群組與負責的中心（''＝全部中心）；
 * courses＝課程「費用與審核」直接指定的審核人員，或指定身份（主辦中心的會長／音控／小編）取得的課程（centerKey 非空＝只限該中心學員的報名）。
 */
export type ReviewScope = { all: boolean; center: string | null; groups: { groupId: string; centerKey: string }[]; courses: { courseId: string; centerKey: string }[]; /** 審核人員規則（杜杜龍 2026-12-13，reviewer-rules.ts）：負責的中心、比對到的報名、是否有規則。 */ ruleCenters?: string[]; ruleOrders?: string[]; ruled?: boolean; /** 中心「審核員」職務：可以審核自己的報名（杜杜龍 2026-12-22）；值＝本人會員編號。 */ self?: string };
export async function reviewScope(ctx: Ctx, s: Session, opts: { noRules?: boolean } = {}): Promise<ReviewScope> {
  if (s.role === "admin") return { all: true, center: null, groups: [], courses: [] };
  // 審核人員規則與下面的批次查詢互不相依：同時送出（2026-12-14 健康檢查：原本先等規則再查，多一趟）。
  // noRules＝只需要「審核群組／指定課程」（例如課程頁判斷能不能看報名名單），不必為了規則去中央查上千位會員的資料。
  const ruleP = opts.noRules ? Promise.resolve({ ruled: false, centers: [] as string[], orderIds: [] as string[] }) : ruleScope(ctx, s.sub).catch(() => ({ ruled: false, centers: [] as string[], orderIds: [] as string[] }));
  const [[g, direct, eds, rc], rule] = await Promise.all([ctx.db.batch([
    ctx.db.prepare("SELECT DISTINCT group_id, center_key FROM review_group_members WHERE member_sub = ?").bind(s.sub),
    ctx.db.prepare("SELECT course_id FROM course_reviewers WHERE member_sub = ?").bind(s.sub),
    ctx.db.prepare("SELECT center_key FROM course_editors WHERE member_sub = ?").bind(s.sub),
    ctx.db.prepare("SELECT id, host_center_key, review_roles FROM courses WHERE review_roles <> ''"),
  ]), ruleP]);
  const courses = (direct.results as { course_id: string }[]).map((r) => ({ courseId: r.course_id, centerKey: "" }));
  const editorCenters = (eds.results as { center_key: string }[]).map((r) => r.center_key);
  for (const c of rc.results as { id: string; host_center_key: string | null; review_roles: string }[]) {
    for (const role of c.review_roles.split(",")) {
      const centers = role === "editor" ? editorCenters : (role === "president" || role === "sound") && s.roles.includes(role) && s.center ? [s.center.key] : [];
      for (const ck of centers) {
        if (c.host_center_key) {
          if (c.host_center_key === ck) courses.push({ courseId: c.id, centerKey: "" });
        } else courses.push({ courseId: c.id, centerKey: ck }); // 總部主辦的課：只審核自己中心學員的報名
      }
    }
  }
  return { all: false, center: s.roles.includes("president") ? (s.center?.key ?? null) : null, groups: (g.results as { group_id: string; center_key: string }[]).map((r) => ({ groupId: r.group_id, centerKey: r.center_key })), courses, ruleCenters: rule.centers, ruleOrders: rule.orderIds, ruled: rule.ruled, ...(s.roles.includes("reviewer") && s.center ? { self: s.sub } : {}) };
}
export const hasScope = (sc: ReviewScope) => sc.all || !!sc.center || sc.groups.length > 0 || sc.courses.length > 0 || !!sc.ruled || !!sc.self;

/** 審核範圍的 SQL 條件（套用在 orders o）。 */
export function scopeSql(sc: ReviewScope): { sql: string; args: unknown[] } {
  if (sc.all) return { sql: "1 = 1", args: [] };
  const parts: string[] = [];
  const args: unknown[] = [];
  if (sc.center) {
    parts.push("o.center_key = ?");
    args.push(sc.center);
  }
  for (const g of sc.groups) {
    parts.push(
      `EXISTS (SELECT 1 FROM order_items i JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id AND c.review_group_id = ?)${g.centerKey ? " AND o.center_key = ?" : ""}`,
    );
    args.push(g.groupId, ...(g.centerKey ? [g.centerKey] : []));
  }
  for (const c of sc.courses) {
    parts.push(`EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.course_id = ?)${c.centerKey ? " AND o.center_key = ?" : ""}`);
    args.push(c.courseId, ...(c.centerKey ? [c.centerKey] : []));
  }
  if (sc.ruleCenters?.length) {
    parts.push(`o.center_key IN (${sc.ruleCenters.map(() => "?").join(",")})`);
    args.push(...sc.ruleCenters);
  }
  if (sc.ruleOrders?.length) {
    parts.push(`o.id IN (${sc.ruleOrders.map(() => "?").join(",")})`);
    args.push(...sc.ruleOrders);
  }
  if (sc.self) {
    parts.push("o.member_sub = ?");
    args.push(sc.self);
  }
  return { sql: parts.length ? `(${parts.map((p) => `(${p})`).join(" OR ")})` : "1 = 0", args };
}

export async function canReviewOrder(ctx: Ctx, s: Session, orderId: string): Promise<boolean> {
  const sc = await reviewScope(ctx, s);
  if (!hasScope(sc)) return false;
  const w = scopeSql(sc);
  return !!(await ctx.db.prepare(`SELECT 1 AS ok FROM orders o WHERE o.id = ? AND ${w.sql}`).bind(orderId, ...w.args).first());
}

export function titleOf(s: Session, duty?: string): string {
  const labels: Record<string, string> = { super_admin: "超級管理員", secretary: "總部秘書", president: "會長", register: "報名窗口", collect: "收費窗口", review: "審核員" };
  const role = ["super_admin", "secretary", "president"].find((r) => s.roles.includes(r));
  return labels[role ?? duty ?? (s.roles.includes("reviewer") ? "review" : "")] ?? (s.role === "admin" ? "管理員" : "");
}

export function event(db: D1Database, orderId: string, actor: { sub: string; name: string; title: string }, action: string, x: { reason?: string | null; message?: string; note?: string } = {}): D1PreparedStatement {
  return db
    .prepare("INSERT INTO order_events (id, order_id, actor_sub, actor_name, actor_title, action, reason_code, message, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), orderId, actor.sub, actor.name, actor.title, action, x.reason ?? null, x.message ?? "", x.note ?? "", iso());
}

/**
 * 報名相關要通知審核人員（杜杜龍 2026-12-06 通知重新規劃：每人各一則）：課程直接指定的審核人員、審核群組裡負責這個中心的成員、該中心會長；
 * 非寰宇、沒有中心或沒有窗口時改通知總部。type 預設 task（＝有新待辦，只推播／寄信，不進通知清單；待辦頁直接看報名現況）。
 */
export async function reviewerNotices(ctx: Ctx, o: { id: string; centerKey: string | null; hglobal: boolean; groupId: string | null; courseId?: string | null; memberSub?: string | null }, title: string, body: string, type: NoticeType = "task"): Promise<D1PreparedStatement[]> {
  return notifyEach(ctx.db, await reviewerSubs(ctx.db, o, undefined, ctx.env.CENTRAL_SERVICE_SECRET), type, title, body, `/admin/orders/${o.id}`);
}

/**
 * 負責審核這筆報名的人（通知對象；每日待辦摘要也用這份名單）。
 * memo：一次算很多筆報名時傳同一個 Map，相同的查詢只查一次（每日摘要用，避免排程查詢次數太多）。
 */
export async function reviewerSubs(db: D1Database, o: { centerKey: string | null; hglobal: boolean; groupId: string | null; courseId?: string | null; memberSub?: string | null }, memo?: Map<string, Promise<string[]>>, secret?: string): Promise<Set<string>> {
  const once = (key: string, load: () => Promise<string[]>): Promise<string[]> => {
    if (!memo) return load();
    if (!memo.has(key)) memo.set(key, load());
    return memo.get(key)!;
  };
  const subsOf = (rows: { results: { member_sub: string }[] }) => rows.results.map((r) => r.member_sub);
  const desk: string[] = [];
  if (o.courseId) desk.push(...(await once(`c:${o.courseId}`, async () => subsOf(await db.prepare("SELECT member_sub FROM course_reviewers WHERE course_id = ?").bind(o.courseId).all<{ member_sub: string }>()))));
  if (o.groupId) {
    desk.push(
      ...(await once(`g:${o.groupId}:${o.centerKey ?? ""}`, async () =>
        subsOf(await db.prepare("SELECT DISTINCT member_sub FROM review_group_members WHERE group_id = ? AND (center_key = '' OR center_key = ?)").bind(o.groupId, o.centerKey ?? "\u0000").all<{ member_sub: string }>()),
      )),
    );
  }
  // 審核人員規則（杜杜龍 2026-12-13）：依學員的中心／會後會小組／上手白金／上手鑽石指定的審核人員。
  desk.push(...(await ruleReviewerSubs(db, secret, o, memo as Map<string, Promise<unknown>> | undefined).catch(() => [])));
  const to = new Set(desk);
  if (o.hglobal && o.centerKey) for (const sub of await once(`p:${o.centerKey}`, () => presidentSubs(db, o.centerKey!))) to.add(sub);
  if (!o.hglobal || !o.centerKey || !desk.length) for (const sub of await once("a", () => adminSubs(db))) to.add(sub);
  // 報名人自己不收「有新的報名待審核」推播（自己剛做的事不再通知自己，杜杜龍 2026-12-19）；有審核權限的人改在聊天的系統對話直接按通過（2026-12-22）。
  if (o.memberSub) to.delete(o.memberSub);
  return to;
}

/**
 * 審核人員看到的報名要顯示本名（杜杜龍 2026-12-06）：付費報名在報名當下已存本名快照；
 * 沒有快照的（免費課程、邀請制申請、邀請碼加入、舊資料）即時向會員中心讀本名補上——只放記憶體 10 分鐘，不寫資料庫、不寫日誌（同中央申請卡的做法）。
 * 讀不到（中央「平台設定」沒勾 legal_name、失敗）就只顯示暱稱。
 */
export async function withLegalNames(ctx: Ctx, orders: Order[]): Promise<Order[]> {
  const allSubs = [...new Set(orders.filter((o) => o.memberSub).map((o) => o.memberSub!))];
  // 頭像（審核卡顯示用）：本站已存的優先，沒有再向中央讀（最多 30 位）；都不保存。
  const avatars = new Map<string, string>();
  if (allSubs.length) {
    const prof = await ctx.db.prepare(`SELECT sub, avatar FROM member_profiles WHERE sub IN (${allSubs.map(() => "?").join(",")})`).bind(...allSubs).all<{ sub: string; avatar: string }>();
    for (const r of prof.results) if (r.avatar) avatars.set(r.sub, r.avatar);
    const needAv = allSubs.filter((x) => !avatars.has(x)).slice(0, 100);
    await prefetchMemberFields(ctx.env.CENTRAL_SERVICE_SECRET, needAv, ["avatar"]).catch(() => undefined); // 一次查完（2026-12-09.5）
    await Promise.all(needAv.map(async (x) => { const a = await lookupAvatar(ctx.env.CENTRAL_SERVICE_SECRET, x).catch(() => ""); if (a) avatars.set(x, a); }));
    orders = orders.map((o) => (o.memberSub && avatars.has(o.memberSub) ? { ...o, memberAvatar: avatars.get(o.memberSub)! } : o));
  }
  const subs = [...new Set(orders.filter((o) => !o.legalName && o.memberSub).map((o) => o.memberSub!))];
  if (!subs.length) return orders;
  const names = new Map<string, string>();
  const parts: string[][] = [];
  for (let i = 0; i < subs.length && i < 1000; i += 100) parts.push(subs.slice(i, i + 100));
  for (const m of await Promise.all(parts.map((p) => lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, p).catch(() => new Map<string, string>())))) for (const [k, v] of m) names.set(k, v);
  return orders.map((o) => (!o.legalName && o.memberSub && names.has(o.memberSub) ? { ...o, legalName: names.get(o.memberSub)! } : o));
}

export const METHOD_LABEL: Record<PaymentMethodKey, string> = { cash: "現金", linepay: "LINE Pay", transfer: "網銀轉帳", friend: "託朋友代付" };
/** 報名開通時記下的收款方式（online＝LINE Pay；杜杜龍 2026-12-06）。 */
export const PAID_METHOD_LABEL: Record<string, string> = { cash: "現金", transfer: "轉帳", online: "LINE Pay", vip: "VIP 免繳費", free: "免費" };

export type PaymentRow = { id: string; method: PaymentReport["method"]; last5: string | null; friend_name: string | null; paid_at: string | null; created_at: string; amount_twd: number | null };
export const PAYMENT_COLS = "id, method, last5, friend_name, paid_at, created_at, amount_twd";
export const paymentOf = (p: PaymentRow): PaymentReport => ({ id: p.id, method: p.method, last5: p.last5, friendName: p.friend_name, paidAt: p.paid_at, createdAt: p.created_at, amountTwd: p.amount_twd ?? null });
/** 學員回報的一行摘要：「網銀轉帳｜NT$1,200｜末五碼 54321」（對帳與 CSV 用）。 */
export const paymentText = (p: PaymentReport | undefined): string =>
  p ? [METHOD_LABEL[p.method], p.amountTwd != null ? `NT$${p.amountTwd.toLocaleString("en-US")}` : "", p.last5 ? `末五碼 ${p.last5}` : "", p.friendName ? `朋友 ${p.friendName}` : ""].filter(Boolean).join("｜") : "";


export type RegItem = { courseId: string };
/** 會員自己取消報名：審核中的報名、或免費自動開通的報名都可以反悔取消；已繳費（含 VIP 免繳費）開通的要聯絡窗口。 */
export async function cancelOrder(ctx: Ctx, orderId: string): Promise<{ ok: true }> {
  const s = requireMember(ctx);
  const o = await ctx.db.prepare("SELECT id, member_sub, status, pay_method, join_method FROM orders WHERE id = ?").bind(orderId).first<{ id: string; member_sub: string; status: string; pay_method: string | null; join_method: string }>();
  if (!o || o.member_sub !== s.sub) return fail(404, "not_found", "找不到這筆報名");
  const free = o.status === "opened" && (o.pay_method === "free" || o.join_method === "invite");
  if (o.status !== "pending" && !free) fail(409, "not_cancellable", o.status === "opened" ? "已繳費開通的報名無法自行取消，請聯絡報名窗口" : "這筆報名已退回，不需要取消");
  await ctx.db.batch([
    ctx.db.prepare("DELETE FROM notifications WHERE (link = ?1 OR link = ?2)").bind(`/orders/${orderId}`, `/admin/orders/${orderId}`),
    ctx.db.prepare("DELETE FROM enrollments WHERE source_order_id = ?").bind(orderId),
    ctx.db.prepare("DELETE FROM orders WHERE id = ?").bind(orderId),
    audit(ctx.db, s.sub, free ? "order.cancel_free" : "order.cancel", "order", orderId),
  ]);
  return { ok: true };
}


// ---------- 報名名單（杜杜龍 2026-11-20）：課程設定第七項；有審核權限的人都能看、都能移除學員 ----------
export type RosterAccess = { s: Session; w: { sql: string; args: unknown[] } };
/** 能看報名名單的人：超級管理員與有課程編輯權的人看全部；其他有審核權限的人只看自己審核範圍內的報名。 */
export async function rosterAccess(ctx: Ctx, courseId: string): Promise<RosterAccess> {
  const s = requireMember(ctx);
  const c = await ctx.db.prepare("SELECT host_center_key, created_by_sub FROM courses WHERE id = ?").bind(courseId).first<{ host_center_key: string | null; created_by_sub: string }>();
  if (!c) return fail(404, "not_found", "找不到這門課程");
  const rights = await rightsOf(ctx);
  if (s.role === "admin" || (rights.any && courseCan(rights, s, c).edit)) return { s, w: { sql: "1 = 1", args: [] } };
  const sc = await reviewScope(ctx, s);
  if (!hasScope(sc)) fail(403, "forbidden", "只有課程管理者與審核人員可以看報名名單");
  return { s, w: scopeSql(sc) };
}
/** 每位學員只列最新的一筆報名。 */
export const ROSTER_LATEST = "o.id = (SELECT o2.id FROM orders o2 JOIN order_items i2 ON i2.order_id = o2.id WHERE i2.course_id = i.course_id AND o2.member_sub = o.member_sub ORDER BY o2.created_at DESC, o2.rowid DESC LIMIT 1)";
export type RosterDb = { id: string; member_sub: string; member_name_snapshot: string; center_label: string; status: "opened" | "pending" | "rejected"; total_twd: number; join_method: string; created_at: string; revoked_at: string | null; needs_review?: number };
export const rosterMethod = (r: RosterDb): RosterRow["method"] => (r.join_method === "batch" ? "batch" : r.join_method === "invite" ? "invite" : r.join_method === "invite_request" ? "invite_request" : r.needs_review === 1 || r.total_twd > 0 ? "paid" : "free");

export async function rosterRows(ctx: Ctx, courseId: string, a: RosterAccess, opts: { filter: string; q: string; limit: number; offset: number }): Promise<{ rows: (RosterDb)[]; total: number; counts: Roster["counts"] }> {
  const base = `FROM orders o JOIN order_items i ON i.order_id = o.id WHERE i.course_id = ? AND ${ROSTER_LATEST} AND ${a.w.sql}`;
  const baseArgs = [courseId, ...a.w.args];
  const q = opts.q.trim().slice(0, 30);
  const qSql = q ? " AND (o.member_name_snapshot LIKE ? ESCAPE '\\' OR o.center_label LIKE ? ESCAPE '\\')" : "";
  const qArgs = q ? [`%${q.replace(/[%_\\]/g, "\\$&")}%`, `%${q.replace(/[%_\\]/g, "\\$&")}%`] : [];
  const f = opts.filter === "pending" ? " AND o.status = 'pending'" : opts.filter === "invite" ? " AND o.join_method = 'invite'" : opts.filter === "opened" ? " AND o.status = 'opened'" : "";
  const [list, cnt] = await ctx.db.batch([
    ctx.db.prepare(`SELECT o.id, o.member_sub, o.member_name_snapshot, o.center_label, o.status, o.total_twd, o.join_method, o.created_at, o.revoked_at, o.needs_review ${base}${qSql}${f} ORDER BY o.created_at DESC, o.rowid DESC LIMIT ? OFFSET ?`).bind(...baseArgs, ...qArgs, opts.limit, opts.offset),
    ctx.db.prepare(`SELECT COUNT(*) AS n_all, COALESCE(SUM(o.status = 'pending'), 0) AS n_pending, COALESCE(SUM(o.join_method = 'invite'), 0) AS n_invite, COALESCE(SUM(o.status = 'opened'), 0) AS n_opened ${base}${qSql}`).bind(...baseArgs, ...qArgs),
  ]);
  const c = (cnt.results[0] ?? {}) as { n_all: number; n_pending: number; n_invite: number; n_opened: number };
  const counts = { all: c.n_all ?? 0, pending: c.n_pending ?? 0, invite: c.n_invite ?? 0, opened: c.n_opened ?? 0 };
  const total = opts.filter === "pending" ? counts.pending : opts.filter === "invite" ? counts.invite : opts.filter === "opened" ? counts.opened : counts.all;
  return { rows: list.results as RosterDb[], total, counts };
}

export async function rosterOf(ctx: Ctx, courseId: string): Promise<Roster> {
  const a = await rosterAccess(ctx, courseId);
  const page = Math.max(1, Number(ctx.url.searchParams.get("page")) || 1);
  const pageSize = 50;
  const { rows, total, counts } = await rosterRows(ctx, courseId, a, { filter: ctx.url.searchParams.get("filter") ?? "all", q: ctx.url.searchParams.get("q") ?? "", limit: pageSize, offset: (page - 1) * pageSize });
  // 上手白金／鑽石只讀「這一頁」，由中央即時提供（不保存）。
  const uplines = await lookupUplines(ctx.env.CENTRAL_SERVICE_SECRET, rows.map((r) => r.member_sub)).catch(() => undefined);
  return {
    rows: rows.map((r): RosterRow => ({ orderId: r.id, memberSub: r.member_sub, name: r.member_name_snapshot, center: r.center_label, method: rosterMethod(r), status: r.revoked_at ? "rejected" : r.status, createdAt: r.created_at, uplinePlatinum: uplines?.get(r.member_sub)?.platinum ?? null, uplineDiamond: uplines?.get(r.member_sub)?.diamond ?? null })),
    total,
    counts,
    page,
    pageSize,
    uplineAvailable: !!uplines,
    ...(!uplines && rows.length ? { uplineError: lastUplineError || "原因不明" } : {}),
  };
}

export async function rosterCsv(ctx: Ctx, courseId: string): Promise<Response> {
  const a = await rosterAccess(ctx, courseId);
  const title = (await ctx.db.prepare("SELECT title FROM courses WHERE id = ?").bind(courseId).first<{ title: string }>())?.title ?? "";
  const { rows } = await rosterRows(ctx, courseId, a, { filter: "all", q: "", limit: 5000, offset: 0 });
  const uplines = await lookupUplines(ctx.env.CENTRAL_SERVICE_SECRET, rows.map((r) => r.member_sub)).catch(() => undefined);
  const methodLabel = { free: "免費報名", paid: "付費報名", invite: "邀請碼加入", invite_request: "無邀請碼申請", batch: "系列批次加入" } as const;
  const statusLabel = (r: RosterDb) => (r.revoked_at ? "已移除" : r.status === "opened" ? "已開通" : r.status === "rejected" ? "已退回" : "待審核");
  const lines = [
    ["姓名", "中心", "報名方式", "狀態", "報名時間", "上手白金", "上手鑽石"],
    ...rows.map((r) => [r.member_name_snapshot, r.center_label, methodLabel[rosterMethod(r)], statusLabel(r), r.created_at, uplines ? (uplines.get(r.member_sub)?.platinum ?? "") : "未提供", uplines ? (uplines.get(r.member_sub)?.diamond ?? "") : "未提供"]),
  ];
  await audit(ctx.db, a.s.sub, "roster.export", "course", courseId, String(rows.length)).run();
  return new Response("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="roster-${courseId}-${iso().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
  void title;
}

/** 移除資格：已開通的取消開通、待審核的退回；通知學員；審核人員也可以做（杜杜龍 2026-11-20）。 */
export async function rosterRemove(ctx: Ctx, courseId: string, orderId: string): Promise<{ ok: true }> {
  const a = await rosterAccess(ctx, courseId);
  const row = await ctx.db
    .prepare(`SELECT o.id, o.member_sub, o.status FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id = ? AND i.course_id = ? AND ${a.w.sql}`)
    .bind(orderId, courseId, ...a.w.args)
    .first<{ id: string; member_sub: string; status: string }>();
  if (!row) return fail(404, "not_found", "找不到這位學員的報名");
  if (row.status === "rejected") fail(409, "already_removed", "這筆報名已經是退回或移除的狀態");
  const title = (await ctx.db.prepare("SELECT title FROM courses WHERE id = ?").bind(courseId).first<{ title: string }>())?.title ?? "";
  const now = iso();
  await ctx.db.batch([
    ctx.db.prepare("UPDATE orders SET status = 'rejected', deferred = 0, reject_reason = '審核人員移除報名資格', reviewed_by_sub = ?, reviewed_at = ?, revoked_at = ? WHERE id = ?").bind(a.s.sub, now, now, orderId),
    ctx.db.prepare("DELETE FROM enrollments WHERE source_order_id = ?").bind(orderId),
    event(ctx.db, orderId, { sub: a.s.sub, name: a.s.name, title: titleOf(a.s, await dutyOf(ctx, a.s)) }, "revoke", { reason: null, message: "由報名名單移除資格", note: "" }),
    notify(ctx.db, { sub: row.member_sub }, "order", "報名資格已被移除", `課程：${title}`, `/course/${courseId}`),
    audit(ctx.db, a.s.sub, "roster.remove", "order", orderId, courseId),
  ]);
  return { ok: true };
}

// ---------- 訂閱名單（杜杜龍 2026-12-08）：不需要報名的課程，「報名名單」改成「訂閱名單」；只有超級管理員與能編輯這門課的人看得到 ----------
async function subscriberAccess(ctx: Ctx, courseId: string): Promise<Session> {
  const s = requireMember(ctx);
  const c = await ctx.db.prepare("SELECT host_center_key, created_by_sub FROM courses WHERE id = ?").bind(courseId).first<{ host_center_key: string | null; created_by_sub: string }>();
  if (!c) return fail(404, "not_found", "找不到這門課程");
  if (s.role === "admin") return s;
  const rights = await rightsOf(ctx);
  if (!(rights.any && courseCan(rights, s, c).edit)) fail(403, "forbidden", "只有課程管理者可以看訂閱名單");
  return s;
}
const SUB_FROM = "FROM center_subscriptions cs LEFT JOIN member_profiles mp ON mp.sub = cs.member_sub WHERE cs.center_key = ?";
async function subscriberRows(ctx: Ctx, courseId: string, q: string, limit: number, offset: number) {
  const term = q.trim().slice(0, 30);
  const qSql = term ? " AND COALESCE(mp.name, '') LIKE ? ESCAPE '\\'" : "";
  const args: unknown[] = [`course:${courseId}`, ...(term ? [`%${term.replace(/[%_\\]/g, "\\$&")}%`] : [])];
  const [list, cnt] = await ctx.db.batch([
    ctx.db.prepare(`SELECT COALESCE(mp.name, '') AS name, COALESCE(mp.avatar, '') AS avatar, cs.created_at ${SUB_FROM}${qSql} ORDER BY cs.created_at DESC LIMIT ? OFFSET ?`).bind(...args, limit, offset),
    ctx.db.prepare(`SELECT COUNT(*) AS n ${SUB_FROM}${qSql}`).bind(...args),
  ]);
  const rows = (list.results as { name: string; avatar: string; created_at: string }[]).map((r) => ({ name: r.name, avatar: r.avatar, subscribedAt: r.created_at }));
  return { rows, total: ((cnt.results[0] ?? {}) as { n?: number }).n ?? 0 };
}
export async function subscribersOfCourse(ctx: Ctx, courseId: string): Promise<Subscribers> {
  await subscriberAccess(ctx, courseId);
  const page = Math.max(1, Number(ctx.url.searchParams.get("page")) || 1);
  const pageSize = 50;
  const { rows, total } = await subscriberRows(ctx, courseId, ctx.url.searchParams.get("q") ?? "", pageSize, (page - 1) * pageSize);
  return { rows, total, page, pageSize };
}
export async function subscribersCsv(ctx: Ctx, courseId: string): Promise<Response> {
  const s = await subscriberAccess(ctx, courseId);
  const { rows } = await subscriberRows(ctx, courseId, "", 5000, 0);
  await audit(ctx.db, s.sub, "subscribers.export", "course", courseId, String(rows.length)).run();
  const lines = [["姓名", "訂閱時間"], ...rows.map((r) => [r.name || NO_LEGAL_NAME, r.subscribedAt])];
  return new Response("\ufeff" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="subscribers-${courseId}-${iso().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}

/** 這位登入者能不能看這門課的報名名單（只用來決定要不要顯示入口；真正的權限在 rosterAccess）。 */
export async function canSeeRoster(ctx: Ctx, s: Session | null, row: { id: string; review_group_id: string | null }, manages: boolean): Promise<boolean> {
  if (!s) return false;
  if (manages || s.role === "admin") return true;
  const sc = await reviewScope(ctx, s, { noRules: true });
  return sc.groups.some((g) => g.groupId === row.review_group_id) || sc.courses.some((c) => c.courseId === row.id);
}

/** 這筆報名的收費窗口姓名：課程審核群組裡學員中心的收費窗口；該中心沒有指定就用「全部中心」的。 */
export async function orderCollectors(ctx: Ctx, orderId: string, center: string | null): Promise<string[]> {
  const { results } = await ctx.db
    .prepare(
      "SELECT DISTINCT m.member_name FROM review_group_members m JOIN courses c ON c.review_group_id = m.group_id JOIN order_items i ON i.course_id = c.id WHERE i.order_id = ? AND m.duty = 'collect' AND m.member_name <> '' AND (m.center_key = ? OR (m.center_key = '' AND NOT EXISTS (SELECT 1 FROM review_group_members x WHERE x.group_id = m.group_id AND x.duty = 'collect' AND x.center_key = ?)))",
    )
    .bind(orderId, center ?? "\u0000", center ?? "\u0000")
    .all<{ member_name: string }>();
  return results.map((r) => r.member_name);
}

/** 幫報名清單補上學員回報的繳費紀錄（待辦卡片與對帳要顯示）。 */
export async function withPayments(db: D1Database, orders: Order[]): Promise<Order[]> {
  if (!orders.length) return orders;
  const map = new Map<string, PaymentReport[]>();
  for (let i = 0; i < orders.length; i += 90) {
    const part = orders.slice(i, i + 90).map((o) => o.id);
    const { results } = await db
      .prepare(`SELECT id, order_id, method, last5, friend_name, paid_at, created_at, amount_twd FROM order_payments WHERE order_id IN (${part.map(() => "?").join(",")}) ORDER BY created_at, rowid`)
      .bind(...part)
      .all<PaymentRow & { order_id: string }>();
    for (const p of results) map.set(p.order_id, [...(map.get(p.order_id) ?? []), paymentOf(p)]);
  }
  return orders.map((o) => ({ ...o, payments: map.get(o.id) ?? [] }));
}

/**
 * 我的待辦（杜杜龍 2026-12-06 通知重新規劃）：不是通知，而是直接看資料現況，誰處理完所有人那邊都會自動消失。
 * - reviews：我能審核、還在審核中（含延後再審）的報名，不含自己的；學員已回報繳費的排前面，其餘先報名的在前。
 * - mine：我自己還在審核中的報名（待繳費、窗口核對中、需補件）。
 * - comments／recipes：總部才有；被檢舉待處理的留言數、待審核的食譜投稿。
 */
/** 報名審核紀錄：我的審核範圍內、以及我自己審核過的，全部留著（新到舊最多 1000 筆），照審核時間由舊到新。 */
export async function reviewLog(ctx: Ctx): Promise<ReviewLogItem[]> {
  const s = requireMember(ctx);
  const sc = await reviewScope(ctx, s);
  const w = hasScope(sc) ? scopeSql(sc) : { sql: "1 = 0", args: [] };
  const { results } = await ctx.db
    .prepare(
      `SELECT o.id, o.member_sub, o.member_name_snapshot, o.legal_name, o.center_label, o.hglobal, o.status, o.revoked_at, o.reject_reason, o.reviewed_at,
        (SELECT json_group_array(json_object('id', COALESCE((SELECT k.id FROM courses k WHERE k.id = i.course_id), ''), 'title', i.title_snapshot)) FROM order_items i WHERE i.order_id = o.id) AS courses,
        COALESCE((SELECT e.actor_name FROM order_events e WHERE e.order_id = o.id AND e.action IN ('paid', 'vip', 'reject', 'revoke') ORDER BY e.created_at DESC LIMIT 1), (SELECT p.name FROM member_profiles p WHERE p.sub = o.reviewed_by_sub), '') AS by_name,
        COALESCE((SELECT e.actor_sub FROM order_events e WHERE e.order_id = o.id AND e.action IN ('paid', 'vip', 'reject', 'revoke') ORDER BY e.created_at DESC LIMIT 1), o.reviewed_by_sub) AS by_sub
       FROM orders o WHERE o.reviewed_at IS NOT NULL AND o.reviewed_by_sub IS NOT NULL AND o.status IN ('opened', 'rejected') AND (o.reviewed_by_sub = ? OR ${w.sql}) ORDER BY o.reviewed_at DESC LIMIT 1000`,
    )
    .bind(s.sub, ...w.args)
    .all<{ id: string; member_sub: string; member_name_snapshot: string; legal_name: string | null; center_label: string | null; hglobal: number; status: string; revoked_at: string | null; reject_reason: string | null; reviewed_at: string; courses: string; by_name: string; by_sub: string }>();
  const subs = [...new Set(results.filter((r) => !r.legal_name).map((r) => r.member_sub))];
  const names = new Map<string, string>();
  const parts: string[][] = [];
  for (let i = 0; i < subs.length; i += 100) parts.push(subs.slice(i, i + 100));
  for (const m of await Promise.all(parts.map((p) => lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, p).catch(() => new Map<string, string>())))) for (const [k, v] of m) names.set(k, v);
  return results.reverse().map((r) => ({
    id: r.id,
    memberSub: r.member_sub,
    courses: JSON.parse(r.courses) as { id: string; title: string }[],
    bySub: r.by_sub,
    name: applicantLabel(r.legal_name || names.get(r.member_sub), r.member_name_snapshot) || "會員",
    titles: (JSON.parse(r.courses) as { title: string }[]).map((x) => x.title),
    centerLabel: r.center_label ?? "",
    hglobal: !!r.hglobal,
    result: r.revoked_at ? "revoked" : r.status === "opened" ? "approved" : "rejected",
    reason: r.status === "rejected" && !r.revoked_at ? (r.reject_reason ?? "") : "",
    byName: r.by_name,
    at: r.reviewed_at,
  }));
}

export async function myTasks(ctx: Ctx): Promise<MyTasks> {
  const s = requireMember(ctx);
  const admin = s.role === "admin";
  const [mineRows, reviewRows, comments, recipes] = await Promise.all([
    ctx.db.prepare(`${ORDER_SELECT} WHERE o.member_sub = ? AND o.status = 'pending' ORDER BY o.created_at DESC LIMIT 50`).bind(s.sub).all<OrderRow>().then((r) => r.results),
    (async () => {
      const sc = await reviewScope(ctx, s);
      if (!hasScope(sc)) return [];
      const w = scopeSql(sc);
      return (await ctx.db.prepare(`${ORDER_SELECT} WHERE ${w.sql} AND o.status = 'pending' ORDER BY o.created_at LIMIT 200`).bind(...w.args).all<OrderRow>()).results;
    })(),
    admin ? ctx.db.prepare("SELECT COUNT(DISTINCT comment_id) AS n FROM comment_reports").first<{ n: number }>().then((r) => r?.n ?? 0) : Promise.resolve(0),
    admin
      ? ctx.db.prepare("SELECT id, title, author_name FROM recipes WHERE status = 'pending' ORDER BY updated_at LIMIT 50").all<{ id: string; title: string; author_name: string | null }>().then((r) => r.results.map((x) => ({ id: x.id, title: x.title, authorName: x.author_name ?? "" })))
      : Promise.resolve([]),
  ]);
  const [mine, reviews] = await Promise.all([hydrateOrders(ctx.db, mineRows).then((o) => withPayments(ctx.db, o)), hydrateOrders(ctx.db, reviewRows).then((o) => withPayments(ctx.db, o)).then((o) => withLegalNames(ctx, o))]);
  const reported = (o: Order) => ((o.payments?.length ?? 0) > 0 ? 0 : 1);
  reviews.sort((a, b) => reported(a) - reported(b) || a.createdAt.localeCompare(b.createdAt));
  // 有審核權限的人可以審核自己的報名（杜杜龍 2026-12-22）：同一筆只放在「要審核」，不再另外出現一張「等待審核中」。
  const canDo = new Set(reviews.map((o) => o.id));
  return { reviews, mine: mine.filter((o) => !canDo.has(o.id)), comments, recipes };
}
