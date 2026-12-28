/** 審核報名：通過、退回（一定要寫原因）、移除資格；可以一次多勾。 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, many, rows, st, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { csv } from "../../kernel/csv.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { queued } from "../../kernel/jobs.ts";
import { unnotify } from "../../kernel/notify.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { type Card, ORDER_LABEL, type OrderState, type ReviewPage, type ReviewRow, clip, twStamp, viaLabel } from "../../shared.ts";
import { DONE, type EventRow, type OrderRow, WAIT, addEvents, dutyOf, event, faceOf, nameCell, upText, uplines } from "./data.ts";
import { Desk, type Scope, canReview, scopeOf, scopeSql } from "./desk.ts";
import { TELL_AFTER } from "./tell.ts";

const IN = "IN (SELECT value FROM json_each(?))";
const PAGE = 40;

async function reviewRows(c: Ctx, list: readonly OrderRow[], full = true): Promise<ReviewRow[]> {
  const done = JSON.stringify(list.filter((o) => o.state !== "pending").map((o) => o.id));
  const [cat, up, events] = await Promise.all([
    c.catalog(),
    uplines(c, full ? list.map((o) => o.member_id) : []),
    full && done !== "[]" ? rows<EventRow>(c.db, `SELECT * FROM order_events WHERE order_id ${IN} AND what <> 'send' ORDER BY at, rowid`, done) : [],
  ]);
  // 名冊剛好沒回答：先用報名當下記的名字，不要整頁打不開。
  const cards = await c.roster.cards([...list.map((o) => o.member_id), ...events.map((e) => e.by_id)]).catch(() => new Map<string, Card>());
  return list.map((o) => {
    const x = cat.courses.get(o.course_id);
    return {
      id: o.id, state: o.state, via: o.via, need: o.need === 1, who: faceOf(cards, o.member_id, o), up: full ? upText(up(o.member_id)) : "",
      course: o.course_id, title: x?.title ?? o.title, path: x?.path ?? null, at: o.at,
      log: events.filter((e) => e.order_id === o.id).map((e) => ({ what: e.what, by: cards.get(e.by_id)?.name ?? "", title: e.by_title, text: e.text, at: e.at })),
    };
  });
}

/** 要審的（沒處理）、審過的；加上課程、中心、關鍵字。 */
async function condsOf(c: Ctx, s: Scope): Promise<{ sql: string; args: string[]; done: boolean }> {
  const w = scopeSql(s);
  const done = c.q("state") === "done";
  // 一般免費課程自動開通的不用列：沒有人要審。
  const conds = [w.sql, done ? "o.state <> 'pending' AND (o.need = 1 OR o.via <> '')" : "o.state = 'pending'"];
  const args = [...w.args];
  const add = (sql: string, ...v: string[]) => void (conds.push(sql), args.push(...v));
  if (c.q("course")) add("o.course_id = ?", c.q("course")!);
  if (c.q("unit")) add("o.unit_id = ?", c.q("unit")!);
  const q = (c.q("q") ?? "").trim().slice(0, 50);
  if (q) {
    // 名字以名冊現在的為準（剛填本名的、還沒填的都找得到）；名冊讀不到才只靠報名當下記的
    const who = await c.roster.people({ text: q, limit: 100 }).then((l) => l.map((x) => x.id), () => []);
    add("(instr(o.name, ?) > 0 OR instr(o.title, ?) > 0 OR o.id = ? OR o.member_id IN (SELECT value FROM json_each(?)))", q, q, q, JSON.stringify(who));
  }
  if (c.q("after")) add(done ? "o.at < ?" : "o.at > ?", c.q("after")!);
  return { sql: conds.join(" AND "), args, done };
}
async function myScope(c: Ctx): Promise<Scope> {
  const s = await scopeOf(c);
  return canReview(s) ? s : fail(403, "forbidden", "只有負責審核報名的人可以看");
}
const waiting = (c: Ctx, s: Scope): Stmt => {
  const w = scopeSql(s);
  return st(c.db, `SELECT COUNT(*) AS n FROM orders o WHERE o.state = 'pending' AND ${w.sql}`, ...w.args);
};
/** GET /orders/review?state=pending|done&course=&unit=&q=&after=：要審的（放最久的在前面）、審過的（新的在前面）。 */
export async function reviewPage(c: Ctx): Promise<ReviewPage> {
  const s = await myScope(c);
  const { sql, args, done } = await condsOf(c, s);
  const [list, [wait]] = await many<[OrderRow, { n: number }]>(c.db, st(c.db, `SELECT o.* FROM orders o WHERE ${sql} ORDER BY o.at ${done ? "DESC" : ""} LIMIT ${PAGE + 1}`, ...args), waiting(c, s));
  const page = list.slice(0, PAGE);
  return { items: await reviewRows(c, page), next: list.length > PAGE ? page.at(-1)!.at : null, wait: wait?.n ?? 0 };
}
/** 我負責審核的還有幾筆；沒有審核的工作是 null。 */
export async function reviewWait(c: Ctx): Promise<number | null> {
  const s = await scopeOf(c);
  return canReview(s) ? ((await many<[{ n: number }]>(c.db, waiting(c, s)))[0][0]?.n ?? 0) : null;
}
/** GET /orders/review.csv：畫面上篩選到的那些，最多 5000 筆。 */
export async function reviewCsv(c: Ctx): Promise<Response> {
  const { sql, args, done } = await condsOf(c, await myScope(c));
  const list = await rows<OrderRow>(c.db, `SELECT o.* FROM orders o WHERE ${sql} ORDER BY o.at DESC LIMIT 5000`, ...args);
  const [cat, up, cards] = await Promise.all([c.catalog(), uplines(c, list.map((o) => o.member_id)), c.roster.cards(list.flatMap((o) => [o.member_id, o.by_id])).catch(() => new Map<string, Card>())]);
  await write(c.db, [audit(c, "roster.export", "order", "", `報名審核${done ? "紀錄" : "待審核"}（${list.length} 筆）`)]);
  return csv(done ? "報名審核紀錄" : "待審核的報名", [
    ["報名編號", "姓名", "獎銜", "中心", "上手白金", "上手鑽石", "課程", "報名方式", "狀態", "報名時間", "審核人", "審核時間", "原因"],
    ...list.map((o) => {
      const who = faceOf(cards, o.member_id, o);
      const u = up(o.member_id);
      return [o.id, nameCell(who), who.rank, who.center, u.platinum, u.diamond, cat.courses.get(o.course_id)?.title ?? o.title, viaLabel(o.via, o.need === 1), ORDER_LABEL[o.state], twStamp(o.at), o.by_id ? nameCell(faceOf(cards, o.by_id)) : "", o.done_at ? twStamp(o.done_at) : "", o.why];
    }),
  ]);
}

/** 把一批報名改成新的狀態：資格、紀錄、通知、復原都一起。from＝原本要是哪些狀態。 */
async function decide(c: Ctx, s: Scope, ids: string[], to: "ok" | "back" | "out", why: string, extra?: { sql: string; args: string[] }): Promise<{ done: number; undo: UndoInfo }> {
  const w = extra ?? scopeSql(s);
  const from = to === "out" ? "o.state IN ('pending', 'ok')" : "o.state = 'pending'";
  const list = await rows<OrderRow>(c.db, `SELECT o.* FROM orders o WHERE o.id ${IN} AND ${from} AND ${w.sql}`, JSON.stringify(ids), ...w.args);
  if (!list.length) return fail(409, "done", ids.length > 1 ? "這些報名都處理過了" : "這筆報名已經有人處理過了");
  const by = { id: c.me.id, title: dutyOf(c) };
  const text = to === "ok" ? "通過" : to === "back" ? "退回" : "移除資格";
  const key = JSON.stringify(list.map((o) => o.id));
  const events = list.map((o) => event(c, o.id, to, by, why));
  const back = undoable(c, "orders.review", list.length > 1 ? `已${text} ${list.length} 筆` : `已${text}`, { was: list.map((o) => [o.id, o.state, o.told, o.by_id, o.done_at, o.why]), events: events.map((e) => e.id), by: by.id, at: c.now } satisfies Decided);
  const job = queued(c, { kind: "orders.tell", key: `orders.tell:${back.undo.id}`, payload: { ids: list.map((o) => o.id) }, delay: TELL_AFTER });
  // 兩個人同時按：只有先按的那一位算數，後面每一句都只動「這一次真的改成功的」。
  const mine = (cols: string): string => `SELECT ${cols} FROM orders WHERE id ${IN} AND state = ? AND by_id = ? AND done_at = ?`;
  const won = [key, to, by.id, c.now];
  const [done = 0] = await write(c.db, [
    st(c.db, `UPDATE orders SET state = ?, why = ?, by_id = ?, done_at = ? WHERE id ${IN} AND ${from.replaceAll("o.", "")}`, to, why, by.id, c.now, key),
    to === "ok"
      ? st(c.db, `INSERT INTO enrollments (member_id, course_id, state, order_id, at) ${mine("member_id, course_id, 'ok', id, done_at")} ON CONFLICT(member_id, course_id) DO UPDATE SET state = 'ok', order_id = excluded.order_id, at = excluded.at`, ...won)
      : st(c.db, `DELETE FROM enrollments WHERE (member_id, course_id, order_id) IN (${mine("member_id, course_id, id")})`, ...won),
    ...addEvents(c, events),
    st(c.db, `DELETE FROM order_events WHERE id ${IN} AND order_id NOT IN (${mine("id")})`, JSON.stringify(events.map((e) => e.id)), ...won),
    // 其他審核的人不用再看到「待審核」那一則。
    ...groups(list, WAIT).map((g) => unnotify(c, ...g)),
    back.stmt,
    job.stmt,
    ...list.map((o) => audit(c, `order.${to}`, "order", o.id, why ? `${o.title}：${why}` : o.title)),
  ]);
  if (!done) return fail(409, "done", ids.length > 1 ? "這些報名都處理過了" : "這筆報名已經有人處理過了");
  c.after(job.wake(), "通知報名的人");
  return { done, undo: back.undo };
}
type Decided = { was: [id: string, state: OrderState, told: string, by: string | null, done: string | null, why: string][]; events: string[]; by: string; at: string };
/** 一句最多放 90 個代號。 */
const groups = (list: readonly { id: string }[], name: (id: string) => string): [string, ...string[]][] => {
  const all = list.map((o) => name(o.id));
  const out: [string, ...string[]][] = [];
  for (let i = 0; i < all.length; i += 90) out.push(all.slice(i, i + 90) as [string, ...string[]]);
  return out;
};
/** 只還原他那一次改的；後來又有人處理、或那個人已經重新報名的不動。 */
export async function undoReview(c: Ctx, d: Decided): Promise<void> {
  const still = "by_id = ? AND done_at = ? AND NOT EXISTS (SELECT 1 FROM orders n WHERE n.member_id = orders.member_id AND n.course_id = orders.course_id AND n.at > orders.at)";
  const ids = (await rows<{ id: string }>(c.db, `SELECT id FROM orders WHERE id ${IN} AND ${still}`, JSON.stringify(d.was.map(([id]) => id)), d.by, d.at)).map((x) => x.id);
  if (!ids.length) return fail(409, "changed", "這筆報名後來又有新的變化，不能復原了");
  const list = ids.map((id) => ({ id }));
  const key = JSON.stringify(ids);
  const old = (n: number): string => `json_extract(j.value, '$[${n}]')`;
  await write(c.db, [
    st(c.db, `UPDATE orders SET (state, told, by_id, done_at, why) = (SELECT ${[1, 2, 3, 4, 5].map(old).join(", ")} FROM json_each(?) j WHERE ${old(0)} = orders.id) WHERE id ${IN} AND ${still}`, JSON.stringify(d.was), key, d.by, d.at),
    st(c.db, `DELETE FROM order_events WHERE id ${IN} AND order_id ${IN}`, JSON.stringify(d.events), key),
    st(c.db, `INSERT INTO enrollments (member_id, course_id, state, order_id, at) SELECT member_id, course_id, state, id, at FROM orders WHERE id ${IN} AND state IN ('pending', 'ok') ON CONFLICT(member_id, course_id) DO UPDATE SET state = excluded.state, order_id = excluded.order_id, at = excluded.at`, key),
    // 結果已經通知出去的也收回，免得他看到「通過」又進不去。
    ...groups(list, DONE).map((g) => unnotify(c, ...g)),
    audit(c, "order.undo", "order", ids[0]!, `復原 ${ids.length} 筆審核`),
  ]);
}

/** POST /orders/review { ids, ok, why }：通過或退回，可以一次多筆。 */
export async function review(c: Ctx) {
  const b = await c.body<{ ids?: unknown; ok?: unknown; why?: unknown }>();
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.filter((x): x is string => typeof x === "string"))].slice(0, 200) : [];
  if (!ids.length || typeof b.ok !== "boolean") return fail(400, "bad_input", "請先勾要審核的報名");
  const why = b.ok ? "" : clip(String(b.why ?? "").trim(), 200);
  if (!b.ok && !why) return fail(400, "need_why", "退回要寫原因，他會看到");
  const s = await scopeOf(c);
  if (!canReview(s)) return fail(403, "forbidden", "只有負責審核報名的人可以審");
  return decide(c, s, ids, b.ok ? "ok" : "back", why);
}
/** POST /orders/:id/out { why? }：移除資格。審核的人、課程的管理者都行（小編不行）。 */
export async function takeOut(c: Ctx) {
  const [[o]] = await many<[{ course_id: string }]>(c.db, st(c.db, "SELECT course_id FROM orders WHERE id = ?", c.params.id!));
  if (!o) return notFound("這筆報名");
  const [s, reach, cat] = await Promise.all([scopeOf(c), c.reach(), c.catalog()]);
  const x = cat.courses.get(o.course_id);
  const boss = !!x && reach.manages(x);
  if (!boss && !canReview(s)) return fail(403, "forbidden", "只有課程的管理者和審核的人可以移除");
  const why = clip(String((await c.body<{ why?: unknown }>()).why ?? "").trim(), 200);
  return decide(c, s, [c.params.id!], "out", why, boss ? { sql: "1 = 1", args: [] } : undefined);
}

/** 待辦「報名待審核」：聊天的 AI助理、管理中心的「今天」、早上的提醒都用這一份。 */
export const orderTodos: TodoSource = {
  kind: "order",
  label: "報名待審核",
  unit: "筆",
  icon: "ph-ticket-fill",
  tint: "green",
  mine: async (c) => {
    const s = await scopeOf(c);
    if (!canReview(s)) return { n: 0, items: [] };
    const w = scopeSql(s);
    const [list, [n]] = await many<[OrderRow, { n: number }]>(
      c.db,
      st(c.db, `SELECT o.* FROM orders o WHERE o.state = 'pending' AND ${w.sql} ORDER BY o.at LIMIT 50`, ...w.args),
      st(c.db, `SELECT COUNT(*) AS n FROM orders o WHERE o.state = 'pending' AND ${w.sql}`, ...w.args),
    );
    const show = await reviewRows(c, list, false);
    return {
      n: n?.n ?? 0,
      items: show.map((r) => ({
        id: `order:${r.id}`, kind: "order", who: r.who.id, title: `${r.who.name} 報名「${r.title}」`, at: r.at, link: "/me/orders?tab=wait",
        lines: [[r.who.center, r.who.rank].filter(Boolean).join("・"), viaLabel(r.via, r.need)].filter(Boolean),
        buttons: [
          { label: "通過", path: "/orders/review", body: { ids: [r.id], ok: true }, tone: "main" as const, many: true as const },
          { label: "退回", path: "/orders/review", body: { ids: [r.id], ok: false }, tone: "no" as const, many: true as const, ask: { field: "why", hint: "退回的原因（他會看到）" } },
        ],
      })),
    };
  },
  waiting: async (b: Base) => {
    const list = await rows<OrderRow>(b.db, "SELECT * FROM orders WHERE state = 'pending' ORDER BY at LIMIT 2000");
    if (!list.length) return [];
    const desk = await Desk.open(b);
    return list.map((o) => ({ id: o.id, at: o.at, to: desk.of(o) }));
  },
};
