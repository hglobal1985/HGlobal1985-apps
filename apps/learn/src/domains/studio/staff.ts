/** 誰可以編：每個中心的小編（長期），和「這一堂的幫手」（課程結束自動收回；清單沒有結束日，由給的人自己收回）。 */
import { type EditorRow, type EditorsPage, type HelperRow } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { mustUnit, unitsList } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { notify } from "../../kernel/notify.ts";
import { bump } from "../../kernel/versions.ts";
import { commit } from "./bulk.ts";
import { canOf } from "./rules.ts";
import { openCourse } from "./view.ts";

type Row = Record<string, string | number | null>;
type Pick = { id: string; name: string; avatar: string | null; rank: string };
/** 可以管哪個中心的小編：總部全部（要指定中心）、會長、總編輯和音控只能管自己的。 */
async function scope(c: Ctx, unit?: unknown): Promise<string | null> {
  const r = await c.reach();
  if (r.all) return typeof unit === "string" && unit ? (await mustUnit(c, unit)).id : null;
  return r.unit ?? fail(403, "forbidden", "只有總部、會長、總編輯和音控可以管小編");
}
export async function editorList(c: Ctx): Promise<EditorsPage> {
  const unit = await scope(c);
  const list = await rows<Row>(c.db, `SELECT * FROM course_editors ${unit ? "WHERE unit_id = ?" : ""} ORDER BY created_at`, ...(unit ? [unit] : []));
  const [cards, units] = await Promise.all([c.roster.cards(list.map((r) => String(r.member_id))), unitsList(c)]);
  return {
    units: units.filter((u) => !unit || u.id === unit).map((u) => ({ id: u.id, name: u.name })),
    items: list.map((r): EditorRow => {
      const x = cards.get(String(r.member_id));
      return { member: String(r.member_id), name: x?.name ?? "已經不在名冊", avatar: x?.avatar ?? null, rank: x?.rankName ?? "", unit: String(r.unit_id), center: units.find((u) => u.id === r.unit_id)?.name ?? "", create: r.can_create === 1, editOthers: r.can_edit_others === 1, deleteOthers: r.can_delete_others === 1, moved: x?.center?.id !== r.unit_id };
    }),
  };
}
/** 挑人：打兩個字以上。unit＝只找這個中心的人（小編一定要是那個中心的）。 */
export async function findMembers(c: Ctx, unit: string | null): Promise<{ items: Pick[] }> {
  const text = (c.q("q") ?? "").trim();
  if ([...text].length < 2) return { items: [] };
  // 直接在那個中心裡找：先抓全部同名的再挑中心，名字常見的人會被擠掉。
  const list = unit ? (await c.roster.filter({ units: [unit], text, limit: 20 })).cards : await c.roster.people({ text, limit: 20 });
  return { items: list.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, rank: x.rankName ?? "" })) };
}
export const editorFind = async (c: Ctx) => findMembers(c, (await scope(c, c.q("unit"))) ?? fail(400, "bad_input", "請先選中心"));

const EDITOR = "INSERT INTO course_editors (unit_id, member_id, can_create, can_edit_others, can_delete_others, by_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT(unit_id, member_id) DO UPDATE SET can_create = excluded.can_create, can_edit_others = excluded.can_edit_others, can_delete_others = excluded.can_delete_others, by_id = excluded.by_id, updated_at = excluded.updated_at";
const nameOf = async (c: Ctx, id: string) => (await c.roster.card(id))?.name ?? "這位會員";
/** 改完把原本那一列記下來，復原就是放回去（原本沒有就是拿掉）。 */
async function change(c: Ctx, table: "course_editors" | "course_helpers", key: Record<string, string>, stmt: Stmt, label: string, log: Stmt): Promise<{ undo: UndoInfo; had: boolean }> {
  const cols = Object.keys(key);
  const where = cols.map((k) => `${k} = ?`).join(" AND ");
  const was = (await rows<Row>(c.db, `SELECT * FROM ${table} WHERE ${where}`, ...Object.values(key)))[0] ?? null;
  const back = undoable(c, "studio.staff", label, { table, key, was });
  await commit(c, [stmt, log, back.stmt, bump(c.db, "catalog")]);
  return { undo: back.undo, had: !!was };
}
export async function undoStaff(c: Ctx, d: { table: "course_editors" | "course_helpers"; key: Record<string, string>; was: Row | null }): Promise<void> {
  const cols = Object.keys(d.key);
  const list = [st(c.db, `DELETE FROM ${d.table} WHERE ${cols.map((k) => `${k} = ?`).join(" AND ")}`, ...Object.values(d.key))];
  if (d.was) list.push(st(c.db, `INSERT INTO ${d.table} (${Object.keys(d.was).join(", ")}) VALUES (${Object.keys(d.was).map(() => "?").join(", ")})`, ...Object.values(d.was)));
  await commit(c, [...list, bump(c.db, "catalog")]);
}
/** 被指派、被收回都說一聲（同一個中心一天只說一次；當天又改回來就換成最後的樣子）。 */
async function tellEditor(c: Ctx, member: string, unit: string, on: boolean): Promise<void> {
  const name = (await unitsList(c)).find((u) => u.id === unit)?.name ?? "";
  await notify(c, { type: "role", to: member, group: `editor:${unit}:${member}`, title: on ? `你現在是${name}的小編` : `你不再是${name}的小編`, body: on ? "可以幫忙新增、編輯這個中心的課程。" : "", link: on ? "/find" : undefined });
}
export async function saveEditor(c: Ctx, member: string, b: Record<string, unknown>): Promise<{ undo: UndoInfo }> {
  const unit = (await scope(c, b.unit)) ?? fail(400, "bad_input", "請先選中心");
  const who = (await c.roster.card(member)) ?? fail(404, "not_found", "找不到這位會員");
  if (who.center?.id !== unit) return fail(400, "other_center", `${who.name}不是這個中心的人，不能當這個中心的小編`);
  const n = (k: string) => (b[k] === true ? 1 : 0);
  const { undo, had } = await change(c, "course_editors", { unit_id: unit, member_id: member }, st(c.db, EDITOR, unit, member, n("create"), n("editOthers"), n("deleteOthers"), c.me.id, c.now), "已儲存", audit(c, "editor.set", "member", member, `${who.name}的小編權限：新增${n("create") ? "可以" : "不行"}、改別人的${n("editOthers") ? "可以" : "不行"}、刪別人的${n("deleteOthers") ? "可以" : "不行"}`));
  if (!had) c.after(() => tellEditor(c, member, unit, true), "通知小編");
  return { undo };
}
export async function removeEditor(c: Ctx, member: string, unit: unknown): Promise<{ undo: UndoInfo }> {
  const u = (await scope(c, unit)) ?? fail(400, "bad_input", "請先選中心");
  const name = await nameOf(c, member);
  const { undo, had } = await change(c, "course_editors", { unit_id: u, member_id: member }, st(c.db, "DELETE FROM course_editors WHERE unit_id = ? AND member_id = ?", u, member), `已收回${name}的小編`, audit(c, "editor.remove", "member", member, `收回${name}的小編`));
  if (had) c.after(() => tellEditor(c, member, u, false), "通知小編");
  return { undo };
}

// ───────────── 這一堂的幫手 ─────────────
async function mine(c: Ctx, id: string): Promise<void> {
  const { d } = await openCourse(c, id);
  if (!canOf(d, id).manage) fail(403, "forbidden", "只有課程的管理者可以指定幫手");
}
export async function helperList(c: Ctx, id: string): Promise<{ items: HelperRow[] }> {
  await mine(c, id);
  const list = await rows<Row>(c.db, "SELECT member_id, can_review, can_edit FROM course_helpers WHERE course_id = ? ORDER BY created_at", id);
  const cards = await c.roster.cards(list.map((r) => String(r.member_id)));
  return { items: list.map((r) => ({ member: String(r.member_id), name: cards.get(String(r.member_id))?.name ?? "已經不在名冊", avatar: cards.get(String(r.member_id))?.avatar ?? null, review: r.can_review === 1, edit: r.can_edit === 1 })) };
}
export const helperFind = async (c: Ctx, id: string) => (await mine(c, id), findMembers(c, null));
export async function saveHelper(c: Ctx, id: string, member: string, b: Record<string, unknown>): Promise<{ undo: UndoInfo }> {
  await mine(c, id);
  const name = await nameOf(c, member);
  const [review, edit] = [b.review === true, b.edit === true];
  if (!review && !edit) return removeHelper(c, id, member);
  const stmt = st(c.db, "INSERT INTO course_helpers (course_id, member_id, can_review, can_edit, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(course_id, member_id) DO UPDATE SET can_review = excluded.can_review, can_edit = excluded.can_edit, by_id = excluded.by_id", id, member, Number(review), Number(edit), c.me.id, c.now);
  return change(c, "course_helpers", { course_id: id, member_id: member }, stmt, "已儲存", audit(c, "helper.set", "course", id, `${name}當這一堂的幫手：${[review && "審核報名", edit && "上傳、編輯教材"].filter(Boolean).join("、")}`));
}
export async function removeHelper(c: Ctx, id: string, member: string): Promise<{ undo: UndoInfo }> {
  await mine(c, id);
  const name = await nameOf(c, member);
  return change(c, "course_helpers", { course_id: id, member_id: member }, st(c.db, "DELETE FROM course_helpers WHERE course_id = ? AND member_id = ?", id, member), `已收回${name}`, audit(c, "helper.remove", "course", id, `收回幫手${name}`));
}
