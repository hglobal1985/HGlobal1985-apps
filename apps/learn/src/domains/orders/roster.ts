/** 一門課的名單：要報名的是報名名單，不用報名的是訂閱名單。每次匯出都留操作紀錄。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { csv } from "../../kernel/csv.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ORDER_LABEL, type RosterPage, type RosterRow, norm, twStamp, viaLabel } from "../../shared.ts";
import type { Course } from "../catalog/index.ts";
import { type OrderRow, faceOf, nameCell, uplines } from "./data.ts";
import { canReview, scopeOf, scopeSql } from "./desk.ts";

const PAGE = 60;
type Access = { x: Course; /** 可以移除資格。 */ remove: boolean; where: { sql: string; args: string[] } };
/** 可以改這門課的人看全部；其他審核的人只看自己負責的那幾位。訂閱名單只有可以改這門課的人看得到。 */
async function access(c: Ctx): Promise<Access> {
  const x = (await c.catalog()).courses.get(c.params.id!) ?? notFound("這門課");
  if ((await c.reach()).course(x).edit) return { x, remove: true, where: { sql: "1 = 1", args: [] } };
  if (!x.needsEnroll) return fail(403, "forbidden", "只有可以改這張卡的人看得到訂閱名單");
  const s = await scopeOf(c);
  if (!canReview(s)) return fail(403, "forbidden", "只有課程的管理者和審核的人看得到名單");
  return { x, remove: true, where: scopeSql(s) };
}
async function all(c: Ctx, a: Access): Promise<RosterRow[]> {
  if (!a.x.needsEnroll) {
    const list = await rows<{ member_id: string; at: string }>(c.db, "SELECT member_id, at FROM follows WHERE kind = 'course' AND target_id = ? ORDER BY at DESC LIMIT 5000", a.x.id);
    const cards = await c.roster.cards(list.map((r) => r.member_id));
    return list.map((r) => ({ order: null, who: faceOf(cards, r.member_id), state: null, via: "", need: false, at: r.at, why: "" }));
  }
  const list = await rows<OrderRow>(c.db, `SELECT o.* FROM orders o WHERE o.course_id = ? AND ${a.where.sql} ORDER BY o.at DESC, o.rowid DESC LIMIT 5000`, a.x.id, ...a.where.args);
  // 同一個人報過好幾次的，只列最新的一筆。
  const seen = new Set<string>();
  const last = list.filter((o) => !seen.has(o.member_id) && seen.add(o.member_id));
  const cards = await c.roster.cards(last.map((o) => o.member_id));
  return last.map((o) => ({ order: o.id, who: faceOf(cards, o.member_id, o), state: o.state, via: o.via, need: o.need === 1, at: o.at, why: o.why }));
}
/** GET /courses/:id/roster?state=ok|pending|invite&q=&after= */
export async function rosterPage(c: Ctx): Promise<RosterPage> {
  const a = await access(c);
  const list = await all(c, a);
  const q = norm(c.q("q") ?? "");
  const state = c.q("state");
  const hit = list.filter((r) => (!q || norm(`${r.who.name} ${r.who.center} ${r.who.rank}`).includes(q)) && (!state || (state === "invite" ? r.via === "invite" : r.state === state)));
  const from = c.qn("after", 0, 0, 5000);
  return {
    kind: a.x.needsEnroll ? "orders" : "follows", title: a.x.title, path: a.x.path, items: hit.slice(from, from + PAGE), next: from + PAGE < hit.length ? String(from + PAGE) : null, remove: a.remove && a.x.needsEnroll,
    n: { all: list.length, ok: list.filter((r) => r.state === "ok").length, pending: list.filter((r) => r.state === "pending").length, invite: list.filter((r) => r.via === "invite").length },
  };
}
/** GET /courses/:id/roster.csv */
export async function rosterCsv(c: Ctx): Promise<Response> {
  const a = await access(c);
  const list = await all(c, a);
  const orders = a.x.needsEnroll;
  const up = await uplines(c, orders ? list.map((r) => r.who.id) : []);
  await write(c.db, [audit(c, orders ? "roster.export" : "followers.export", "course", a.x.id, `${a.x.title}（${list.length} 位）`)]);
  return csv(
    `${a.x.title} ${orders ? "報名名單" : "訂閱名單"}`,
    orders
      ? [["姓名", "獎銜", "中心", "報名方式", "狀態", "報名時間", "上手白金", "上手鑽石"], ...list.map((r) => [nameCell(r.who), r.who.rank, r.who.center, viaLabel(r.via, r.need), ORDER_LABEL[r.state!], twStamp(r.at), up(r.who.id).platinum, up(r.who.id).diamond])]
      : [["姓名", "獎銜", "中心", "訂閱時間"], ...list.map((r) => [nameCell(r.who), r.who.rank, r.who.center, twStamp(r.at)])],
  );
}
