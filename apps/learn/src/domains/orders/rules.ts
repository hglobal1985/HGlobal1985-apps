/** 指定誰審哪些人的報名（後台「誰審核報名」），和邀請人當這一堂的幫手。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { audit } from "../../kernel/audit.ts";
import { fail, notFound, randomToken, sha256 } from "../../kernel/http.ts";
import { notified } from "../../kernel/notify.ts";
import { mustUnit, unitsList } from "../../kernel/org.ts";
import { undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { type HelperInvite, RULE_LABEL, type ReviewRule, type ReviewRuleKind, centerTitle, helperWork, iso } from "../../shared.ts";
import { faceOf } from "./data.ts";
import type { RuleRow } from "./desk.ts";

const isKind = (v: unknown): v is ReviewRuleKind => v === "center" || v === "team";
/** GET /admin/review-rules：每一組是誰在審。 */
export async function ruleList(c: Ctx): Promise<{ items: ReviewRule[] }> {
  const [list, units] = await Promise.all([rows<RuleRow>(c.db, "SELECT kind, target_id, member_id FROM reviewer_rules ORDER BY kind, target_id, at"), unitsList(c)]);
  const cards = await c.roster.cards(list.flatMap((r) => (r.kind === "team" ? [r.target_id, r.member_id] : [r.member_id])));
  const out = new Map<string, ReviewRule>();
  for (const r of list) {
    const k = `${r.kind}:${r.target_id}`;
    const name = r.kind === "center" ? centerTitle(units.find((u) => u.id === r.target_id)?.name ?? "已經停用的中心") : faceOf(cards, r.target_id).name;
    if (!out.has(k)) out.set(k, { kind: r.kind, target: { id: r.target_id, name, avatar: r.kind === "team" ? (cards.get(r.target_id)?.avatar ?? null) : null }, people: [] });
    out.get(k)!.people.push(faceOf(cards, r.member_id));
  }
  return { items: [...out.values()] };
}
type Change = { kind: ReviewRuleKind; target: string; member: string; on: boolean };
const change = (c: Ctx, d: Change) =>
  d.on
    ? st(c.db, "INSERT OR IGNORE INTO reviewer_rules (kind, target_id, member_id, by_id, at) VALUES (?, ?, ?, ?, ?)", d.kind, d.target, d.member, c.me.id, c.now)
    : st(c.db, "DELETE FROM reviewer_rules WHERE kind = ? AND target_id = ? AND member_id = ?", d.kind, d.target, d.member);
/** PUT /admin/review-rules { kind, target, member, on } */
export async function saveRule(c: Ctx) {
  const b = await c.body<Partial<Change>>();
  if (!isKind(b.kind) || typeof b.target !== "string" || typeof b.member !== "string" || typeof b.on !== "boolean") return fail(400, "bad_input", "請先選好中心（或上手）和審核的人");
  const who = await c.roster.card(b.member);
  const unit = b.kind === "center" && b.on ? await mustUnit(c, b.target) : null;
  const head = b.kind === "team" ? await c.roster.card(b.target) : null;
  if (b.on && (!who || (b.kind === "team" && !head))) return fail(404, "not_found", "找不到這位會員");
  const d: Change = { kind: b.kind, target: b.target, member: b.member, on: b.on };
  const back = undoable(c, "orders.rule", b.on ? "已指定" : "已拿掉", { ...d, on: !d.on } satisfies Change);
  await write(c.db, [change(c, d), audit(c, "order.rule", "member", d.member, `${d.on ? "指定" : "拿掉"}${who?.name ?? "這位會員"}審核「${unit ? centerTitle(unit.name) : (head?.name ?? d.target)}」${RULE_LABEL[d.kind]}的報名`), back.stmt, bump(c.db, "settings")]);
  c.fresh = true;
  return { undo: back.undo };
}
export async function undoRule(c: Ctx, d: Change): Promise<void> {
  await write(c.db, [change(c, d), bump(c.db, "settings")]);
}

// ───────────── 邀請當這一堂的幫手 ─────────────
const HOURS = 24;
/** POST /courses/:id/helper-invites { review, edit }：產生一個只能用一次、24 小時內有效的網址，傳給對方。 */
export async function makeInvite(c: Ctx) {
  const [cat, reach] = await Promise.all([c.catalog(), c.reach()]);
  const x = cat.courses.get(c.params.id!) ?? notFound("這門課");
  if (!reach.course(x).edit) return fail(403, "forbidden", "只有可以改這張卡的人可以邀請幫手");
  const b = await c.body<{ review?: unknown; edit?: unknown }>();
  const can = { review: b.review === true, edit: b.edit === true };
  if (!can.review && !can.edit) return fail(400, "bad_input", "請先勾要請他幫忙什麼");
  const token = randomToken(18);
  const until = iso(c.ms + HOURS * 3600_000);
  await write(c.db, [
    st(c.db, "INSERT INTO helper_invites (hash, course_id, can_review, can_edit, by_id, until) VALUES (?, ?, ?, ?, ?, ?)", await sha256(token), x.id, Number(can.review), Number(can.edit), c.me.id, until),
    // 順手清掉過期很久的，這張表不會一直變大。
    st(c.db, "DELETE FROM helper_invites WHERE until < ?", iso(c.ms - 7 * 86_400_000)),
    audit(c, "helper.invite", "course", x.id, `${x.title}：${helperWork(can)}`),
  ]);
  return { path: `/review-invite/${token}`, until };
}
type Invite = { hash: string; course_id: string; can_review: number; can_edit: number; by_id: string; until: string; used_by: string | null };
async function openInvite(c: Ctx): Promise<{ r: Invite; page: HelperInvite }> {
  const r = await row<Invite>(c.db, "SELECT hash, course_id, can_review, can_edit, by_id, until, used_by FROM helper_invites WHERE hash = ?", await sha256(c.params.token!));
  const x = r && (await c.catalog()).courses.get(r.course_id);
  if (!r || !x) return fail(404, "not_found", "找不到這個邀請，請確認網址有沒有複製完整");
  const by = (await c.roster.card(r.by_id))?.name ?? "";
  const state = r.used_by ? (r.used_by === c.me.id ? "mine" : "used") : r.until < c.now ? "late" : "open";
  return { r, page: { course: x.id, title: x.title, path: x.path, by, review: r.can_review === 1, edit: r.can_edit === 1, until: r.until, state } };
}
/** GET /helper-invites/:token */
export const invitePage = async (c: Ctx): Promise<HelperInvite> => (await openInvite(c)).page;
/** POST /helper-invites/:token/accept */
export async function acceptInvite(c: Ctx): Promise<HelperInvite> {
  const { r, page } = await openInvite(c);
  if (page.state === "mine") return page;
  if (page.state === "used") return fail(410, "used", "這個邀請已經被別人用掉了，請對方再給你一個");
  if (page.state === "late") return fail(410, "late", "這個邀請超過 24 小時了，請對方再給你一個");
  const tell = notified(c, { type: "role", to: r.by_id, title: "幫手已經加入", body: `${c.me.name}｜${page.title}｜${helperWork(page)}`, link: page.path });
  const [used] = await write(c.db, [
    // 先把邀請佔住：兩個人同時按，只有一位成功。
    st(c.db, "UPDATE helper_invites SET used_by = ?, used_at = ? WHERE hash = ? AND used_by IS NULL", c.me.id, c.now, r.hash),
    st(
      c.db,
      `INSERT INTO course_helpers (course_id, member_id, can_review, can_edit, by_id, created_at) SELECT course_id, used_by, can_review, can_edit, by_id, used_at FROM helper_invites WHERE hash = ? AND used_by = ?
       ON CONFLICT(member_id, course_id) DO UPDATE SET can_review = MAX(can_review, excluded.can_review), can_edit = MAX(can_edit, excluded.can_edit)`,
      r.hash, c.me.id,
    ),
    audit(c, "helper.accept", "course", r.course_id, `${c.me.name}當這一堂的幫手：${helperWork(page)}`),
    ...tell.list,
    bump(c.db, "catalog"),
  ]);
  if (!used) return fail(410, "used", "這個邀請剛剛被別人用掉了，請對方再給你一個");
  c.fresh = true;
  c.after(tell.wake(), "通知邀請的人");
  return { ...page, state: "mine" };
}
