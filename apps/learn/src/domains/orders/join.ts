/**
 * 報名、邀請碼、取消、我的報名紀錄。
 * 順序：這種身分看得到、範圍和獎銜都符合才能報名（指定邀請制不看獎銜，在 gate 裡）→ 有原價、或沒有邀請碼的指定邀請制等審核，其他當下開通。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, row, rows, run, st, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { fail, notFound, randomText } from "../../kernel/http.ts";
import { queued } from "../../kernel/jobs.ts";
import { unnotify } from "../../kernel/notify.ts";
import { undoable } from "../../kernel/undo.ts";
import { type Card, type GateResult, type JoinPage, type JoinResult, type MyOrder, type MyOrders, type OrderPage, iso, twDay } from "../../shared.ts";
import { checkBadges } from "../achieve/uses.ts";
import { type Course, type CourseGate, courseCard, needsReview } from "../catalog/index.ts";
import { followStmt } from "../social/follow.ts";
import { DONE, type EventRow, type OrderRow, WAIT, addEvents, addOrders, deskNames, enroll, event, faceOf, myOrder, upText, uplines } from "./data.ts";
import { Desk, canReview, scopeOf, scopeSql } from "./desk.ts";
import { reviewWait } from "./review.ts";
import { TELL_AFTER } from "./tell.ts";

const FAILS = 5;
const REST = 600_000;

async function courseOf(c: Ctx, id: unknown): Promise<Course> {
  return (await c.catalog()).courses.get(String(id ?? "")) ?? notFound("這門課");
}
/** 不能報名的原因；null＝可以報名。 */
function blocked(x: Course, g: CourseGate, r: GateResult): { status: number; code: string; text: string } | null {
  if (x.status !== "published") return { status: 409, code: "closed", text: "這門課沒有開放報名" };
  if (!x.needsEnroll || (r.open && !g.enrolled.has(x.id))) return { status: 400, code: "no_need", text: "這門課不用報名，直接就能看" };
  if (r.open || r.why === "enroll" || r.why === "pending") return null;
  return { status: r.why === "busy" ? 503 : 403, code: r.why ?? "forbidden", text: r.text };
}
const latest = (c: Ctx, course: string): Promise<OrderRow | null> => (c.viewer ? row<OrderRow>(c.db, "SELECT * FROM orders WHERE member_id = ? AND course_id = ? ORDER BY at DESC LIMIT 1", c.viewer.id, course) : Promise.resolve(null));

/** GET /courses/:id/join：報名頁要的全部內容。訪客也看得到，按了先登入。 */
export async function joinPage(c: Ctx): Promise<JoinPage> {
  const [x, g] = await Promise.all([courseOf(c, c.params.id), c.gate()]);
  const r = g.course(x, true);
  if (r.why === "draft") return notFound("這門課");
  const review = needsReview(x);
  const [order, code, desk] = await Promise.all([
    latest(c, x.id),
    x.inviteOnly ? row<{ n: number }>(c.db, "SELECT invite_code <> '' AS n FROM courses WHERE id = ?", x.id) : null,
    review ? Desk.open(c) : null,
  ]);
  const names = desk && c.viewer ? await deskNames(c, desk, { member_id: c.viewer.id, course_id: x.id, unit_id: c.viewer.center?.id ?? null, ours: Number(c.viewer.kind === "partner") }) : [];
  const no = blocked(x, g, r);
  const has = g.enrolled.has(x.id) ? "你已經報名了" : g.pending.has(x.id) ? "已經送出，審核通過就會通知你" : "";
  return {
    card: courseCard(c, g, x, true), about: x.about, review, code: code?.n === 1, desk: names,
    can: !!c.viewer && !no && !has,
    text: !c.viewer && r.why === "login" ? r.text : no ? no.text : !c.viewer ? "登入後就能報名" : has || (review ? `送出後由${names.length ? names.join("、") : "總部"}審核，通過就會通知你` : "按了就報名成功，不用等審核"),
    order: order ? await myOrder(c, g, order, desk) : null,
  };
}

/** 邀請碼對不對：不分大小寫、不管前後空白；連錯五次停十分鐘，對了歸零。回來的那一句要放進同一個 batch。 */
async function checkCode(c: Ctx, x: Course, code: string): Promise<Stmt> {
  const [[had], [want]] = await many<[{ fails: number; until: string | null }, { code: string }]>(
    c.db,
    st(c.db, "SELECT fails, until FROM code_tries WHERE member_id = ? AND course_id = ?", c.me.id, x.id),
    st(c.db, "SELECT invite_code AS code FROM courses WHERE id = ?", x.id),
  );
  if (!want?.code) return fail(400, "no_code", "這門課沒有設定邀請碼，請直接按「沒有邀請碼」，會有人幫你審核");
  if (had?.until && had.until > c.now) return fail(429, "code_locked", "邀請碼打錯太多次，請 10 分鐘後再試");
  if (code.toLowerCase() !== want.code.trim().toLowerCase()) {
    const fails = (had?.until ? 0 : (had?.fails ?? 0)) + 1;
    const stop = fails >= FAILS;
    await run(c.db, "INSERT INTO code_tries (member_id, course_id, fails, until) VALUES (?, ?, ?, ?) ON CONFLICT(member_id, course_id) DO UPDATE SET fails = excluded.fails, until = excluded.until", c.me.id, x.id, stop ? 0 : fails, stop ? iso(c.ms + REST) : null);
    return fail(stop ? 429 : 403, stop ? "code_locked" : "code_wrong", stop ? "邀請碼連續打錯 5 次，請 10 分鐘後再試" : `邀請碼不對，還可以再試 ${FAILS - fails} 次`);
  }
  return st(c.db, "DELETE FROM code_tries WHERE member_id = ? AND course_id = ?", c.me.id, x.id);
}

/** POST /orders { course, code? } */
export async function join(c: Ctx): Promise<JoinResult> {
  const b = await c.body<{ course?: string; code?: string }>();
  const [x, g, desk] = await Promise.all([courseOf(c, b.course), c.gate(), Desk.open(c)]);
  const no = blocked(x, g, g.course(x, true));
  if (no) return fail(no.status, no.code, no.text);
  const code = x.inviteOnly && typeof b.code === "string" ? b.code.trim() : "";
  const old = await latest(c, x.id);
  const had = async (o: OrderRow): Promise<JoinResult> => ({ order: await myOrder(c, await c.gate(), o, desk), already: true, undo: null });
  // 已經報過（連按兩下、網路重送）：當作成功；審核中的人後來拿到邀請碼，才需要重來一次。
  if (g.enrolled.has(x.id) || (g.pending.has(x.id) && !code)) return old ? had(old) : fail(409, "already", "你已經報名了");
  const right = code ? await checkCode(c, x, code) : null;
  const need = !right && needsReview(x);
  const me = c.me;
  const o: OrderRow = {
    id: `ORD-${twDay(c.ms).replaceAll("-", "")}-${randomText(6).toUpperCase()}`, member_id: me.id, course_id: x.id, title: x.title, state: need ? "pending" : "ok",
    via: right ? "invite" : x.inviteOnly ? "ask" : "", need: Number(need), unit_id: me.center?.id ?? null, unit_name: me.center?.name ?? "", ours: Number(me.kind === "partner"),
    // 免費報名當下開通：沒有人要通知（他自己剛按的）。
    name: me.name, why: "", by_id: null, done_at: need ? null : c.now, told: need || right ? "" : "ok", at: c.now,
  };
  const tell = o.told === o.state ? null : queued(c, { kind: "orders.tell", key: `orders.tell:${o.id}`, payload: { ids: [o.id] }, delay: TELL_AFTER });
  const back = undoable(c, "orders.join", need ? "已送出報名" : "已報名", { id: o.id });
  try {
    await write(c.db, [
      // 先前沒有邀請碼、還在等審核的那一筆撤掉，審核人員的待辦也一起不見。
      ...(right ? [st(c.db, "DELETE FROM enrollments WHERE member_id = ? AND course_id = ? AND state = 'pending'", me.id, x.id), st(c.db, "DELETE FROM orders WHERE member_id = ? AND course_id = ? AND state = 'pending'", me.id, x.id), right, ...(old ? [unnotify(c, WAIT(old.id))] : [])] : []),
      enroll(c, me.id, x.id, need ? "pending" : "ok", o.id),
      ...addOrders(c, [o]),
      ...addEvents(c, [event(c, o.id, "send", { id: me.id, title: "" })]),
      followStmt(c, me.id, "course", x.id, true),
      audit(c, right ? "order.code" : need ? "order.ask" : "order.join", "order", o.id, x.title),
      back.stmt,
      ...(tell ? [tell.stmt] : []),
    ]);
  } catch (e) {
    // 同一個人同一門課只會有一列（資料表的規定）：兩個請求撞在一起時，後到的當作已經報過。
    c.forget();
    const now = await latest(c, x.id);
    if (now && ((await c.gate()).enrolled.has(x.id) || (await c.gate()).pending.has(x.id))) return had(now);
    throw e;
  }
  if (tell) c.after(tell.wake(), "通知審核的人");
  if (!need) c.after(checkBadges(c, me.id), "看有沒有新的徽章");
  c.forget();
  return { order: await myOrder(c, await c.gate(), o, desk), already: false, undo: back.undo };
}

/** 拿掉一筆報名要做的事：資格、訂閱、還沒處理的通知都一起。 */
const dropOrder = (c: Ctx, o: OrderRow): Stmt[] => [
  st(c.db, "DELETE FROM enrollments WHERE member_id = ? AND course_id = ? AND order_id = ?", o.member_id, o.course_id, o.id),
  st(c.db, "DELETE FROM orders WHERE id = ?", o.id),
  followStmt(c, o.member_id, "course", o.course_id, false),
  unnotify(c, WAIT(o.id), DONE(o.id)),
];
type Gone = { order: OrderRow; events: EventRow[]; hidden: number };
/** POST /orders/:id/cancel：審核中、已開通都可以自己取消，不用再問一次。 */
export async function cancel(c: Ctx) {
  const [[o], events, [en]] = await many<[OrderRow, EventRow, { hidden: number }]>(
    c.db,
    st(c.db, "SELECT * FROM orders WHERE id = ? AND member_id = ?", c.params.id!, c.me.id),
    st(c.db, "SELECT * FROM order_events WHERE order_id = ? ORDER BY at", c.params.id!),
    st(c.db, "SELECT hidden FROM enrollments WHERE member_id = ? AND order_id = ?", c.me.id, c.params.id!),
  );
  if (!o) return notFound("這筆報名");
  if (o.state !== "pending" && o.state !== "ok") return fail(409, "done", "這筆報名已經結束，不用取消");
  const back = undoable(c, "orders.cancel", "已取消報名", { order: o, events, hidden: en?.hidden ?? 0 } satisfies Gone);
  await write(c.db, [...dropOrder(c, o), audit(c, "order.cancel", "order", o.id, o.title), back.stmt]);
  return { undo: back.undo };
}
export async function undoCancel(c: Ctx, d: Gone): Promise<void> {
  const o = d.order;
  // 復原前他又重新報了一次：那一筆留著就好。
  if (await row(c.db, "SELECT 1 AS n FROM enrollments WHERE member_id = ? AND course_id = ?", o.member_id, o.course_id)) return;
  const tell = queued(c, { kind: "orders.tell", key: `orders.tell:${o.id}`, payload: { ids: [o.id] } });
  // 審核人員那邊的通知剛剛收掉了：還在等審核的要再通知一次。
  await write(c.db, [...addOrders(c, [{ ...o, told: o.state === "pending" ? "" : o.told }]), ...addEvents(c, d.events), enroll(c, o.member_id, o.course_id, o.state === "ok" ? "ok" : "pending", o.id, o.at), ...(d.hidden ? [st(c.db, "UPDATE enrollments SET hidden = 1 WHERE member_id = ? AND course_id = ?", o.member_id, o.course_id)] : []), followStmt(c, o.member_id, "course", o.course_id, true), tell.stmt]);
  c.after(tell.wake(), "通知審核的人");
}
/** 剛報名就按復原＝取消。 */
export async function undoJoin(c: Ctx, d: { id: string }): Promise<void> {
  const o = await row<OrderRow>(c.db, "SELECT * FROM orders WHERE id = ? AND member_id = ?", d.id, c.me.id);
  if (o) await write(c.db, [...dropOrder(c, o), audit(c, "order.cancel", "order", o.id, o.title)]);
}

/** GET /orders：我的報名紀錄，新的在上面。 */
export async function myOrders(c: Ctx): Promise<MyOrders> {
  const [list, g, review] = await Promise.all([rows<OrderRow>(c.db, "SELECT * FROM orders WHERE member_id = ? ORDER BY at DESC LIMIT 500", c.me.id), c.gate(), reviewWait(c)]);
  const desk = list.some((o) => o.state === "pending") ? await Desk.open(c) : null;
  return { items: await Promise.all(list.map((o) => myOrder(c, g, o, desk))), review };
}
/** GET /orders/:id：本人看自己的；審核的人看得到學員的。 */
export async function orderPage(c: Ctx): Promise<OrderPage> {
  const s = await scopeOf(c);
  const w = scopeSql(s);
  const [[o], events, [mine]] = await many<[OrderRow, EventRow, { n: number }]>(
    c.db,
    st(c.db, "SELECT * FROM orders WHERE id = ?", c.params.id!),
    st(c.db, "SELECT * FROM order_events WHERE order_id = ? ORDER BY at, rowid", c.params.id!),
    st(c.db, `SELECT COUNT(*) AS n FROM orders o WHERE o.id = ? AND ${w.sql}`, c.params.id!, ...w.args),
  );
  const review = canReview(s) && mine?.n === 1;
  if (!o || (o.member_id !== c.me.id && !review)) return notFound("這筆報名");
  const own = o.member_id === c.me.id;
  const [g, cards, desk, up] = await Promise.all([
    c.gate(),
    c.roster.cards([o.member_id, ...events.map((e) => e.by_id)]).catch(() => new Map<string, Card>()),
    o.state === "pending" ? Desk.open(c) : null,
    own ? null : uplines(c, [o.member_id]),
  ]);
  return {
    order: { ...(await myOrder(c, g, o, desk)), cancel: own && (o.state === "pending" || o.state === "ok") }, review,
    who: own ? null : faceOf(cards, o.member_id, o),
    up: up ? upText(up(o.member_id)) : "",
    events: events.map((e) => ({ what: e.what, by: cards.get(e.by_id)?.name ?? (e.by_id === o.member_id ? o.name : ""), title: e.by_title, text: e.text, at: e.at })),
  };
}
