/**
 * 系列範本：把一組欄位一次套用到整個系列（可以先看會改哪些卡），套用過的會記成範本，之後新增的卡自動帶好。
 * 另外兩件整個系列一起做的事：把一門課的學員加進同系列其他課、整個系列搬到別的專區。
 */
import { type ApplyPlan, type CourseFields, type RosterPlan, type StudioDoc, diff } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { Course } from "../catalog/types.ts";
import { seriesOf } from "../catalog/where.ts";
import { commit } from "./bulk.ts";
import { cleanCourse } from "./clean.ts";
import { loadCourse } from "./load.ts";
import { type Change, publish } from "./publish.ts";
import { APPLY_FIELDS, PRICE_FIELDS, type Template, fromTemplate } from "./template.ts";

/** 一次最多這麼多張：太多張要很久，請他分批。 */
const MAX = 60;
export async function applySeries(c: Ctx, id: string, b: { fields?: unknown; courses?: unknown; dry?: unknown }): Promise<ApplyPlan> {
  const cat = await c.catalog();
  const s = cat.series.get(id) ?? notFound("這個系列");
  const src = b.fields && typeof b.fields === "object" ? (b.fields as Record<string, unknown>) : {};
  const keys = Object.keys(src).filter((k) => APPLY_FIELDS.has(k)) as (keyof CourseFields)[];
  if (!keys.length) return fail(400, "bad_input", "請先勾選要套用的項目");
  const all = cleanCourse(src);
  const fields = Object.fromEntries(keys.map((k) => [k, all[k]])) as Partial<CourseFields>;
  const pick = Array.isArray(b.courses) ? new Set(b.courses) : null;
  const list = s.courses.filter((x) => !pick || pick.has(x.id));
  if (list.length > MAX) return fail(400, "too_many", `一次最多套用 ${MAX} 張卡，請分批勾選`);

  const booked = new Set((await rows<{ course_id: string }>(c.db, "SELECT DISTINCT e.course_id FROM enrollments e JOIN courses k ON k.id = e.course_id WHERE k.series_id = ?", id)).map((r) => r.course_id));
  const plan: ApplyPlan["courses"] = [];
  const changes: Change[] = [];
  const mix = (x: Course, doc: StudioDoc): StudioDoc => {
    // 已經有人報名的課，費用不可以被蓋掉。
    const put = Object.fromEntries(Object.entries(fields).filter(([k]) => !(booked.has(x.id) && PRICE_FIELDS.has(k))));
    return { ...doc, course: { ...doc.course, ...put } };
  };
  for (const x of list) {
    if (x.status === "archived") {
      plan.push({ id: x.id, title: x.title, change: [], skip: "已經封存，不套用" });
      continue;
    }
    const cur = await loadCourse(c, x.id);
    if (!cur) continue;
    const change = Object.keys(diff(cur.doc, mix(x, cur.doc))).map((k) => k.slice(2));
    plan.push({ id: x.id, title: x.title, change, skip: booked.has(x.id) && keys.some((k) => PRICE_FIELDS.has(k)) ? "已經有人報名，費用不改" : "" });
    if (change.length) changes.push({ id: x.id, as: "server", quiet: true, note: `套用系列「${s.name}」的設定`, make: (now) => ({ doc: mix(x, now!.doc) }) });
  }
  if (b.dry) return { fields: keys, courses: plan, done: 0, undo: null };
  const had = parse<Template>((await row<{ template_json: string }>(c.db, "SELECT template_json FROM series WHERE id = ?", id))?.template_json, {});
  const keep = st(c.db, "UPDATE series SET template_json = ? WHERE id = ?", JSON.stringify(fromTemplate({ ...had, ...fields })), id);
  const note = audit(c, "series.apply", "series", id, `「${s.name}」套用到 ${changes.length} 張卡`);
  if (!changes.length) {
    await commit(c, [keep, note]);
    return { fields: keys, courses: plan, done: 0, undo: null };
  }
  const { undo } = await publish(c, changes, `已套用到 ${changes.length} 張卡`, [keep, note]);
  return { fields: keys, courses: plan, done: changes.length, undo };
}

/** 把一門課已經開通的學員，加進同系列的其他課（免費加入，不經過審核）。 */
export async function joinRoster(c: Ctx, id: string, b: { from?: unknown; to?: unknown; dry?: unknown }): Promise<RosterPlan> {
  const cat = await c.catalog();
  const s = cat.series.get(id) ?? notFound("這個系列");
  const from = s.courses.find((x) => x.id === b.from) ?? fail(400, "bad_input", "請選要從哪一門課帶名單");
  const want = new Set(Array.isArray(b.to) ? b.to : []);
  const to = s.courses.filter((x) => x.id !== from.id && want.has(x.id));
  if (!to.length) return fail(400, "bad_input", "請選要加進哪幾門課");
  const list = await rows<{ member_id: string; course_id: string; state: string }>(c.db, "SELECT member_id, course_id, state FROM enrollments WHERE course_id IN (SELECT value FROM json_each(?))", JSON.stringify([from.id, ...to.map((x) => x.id)]));
  const members = list.filter((r) => r.course_id === from.id && r.state === "ok").map((r) => r.member_id);
  const plan: RosterPlan["to"] = [];
  const add: [string, string][] = [];
  for (const x of to) {
    if (x.status === "archived" || !x.needsEnroll) {
      plan.push({ id: x.id, title: x.title, add: 0, had: 0, skip: x.status === "archived" ? "已經封存" : "這張卡不用報名" });
      continue;
    }
    const had = new Set(list.filter((r) => r.course_id === x.id).map((r) => r.member_id));
    const fresh = members.filter((m) => !had.has(m));
    plan.push({ id: x.id, title: x.title, add: fresh.length, had: members.length - fresh.length, skip: "" });
    add.push(...fresh.map((m): [string, string] => [m, x.id]));
  }
  if (add.length > 2000) return fail(400, "too_many", "一次最多加 2000 筆，請少選幾門課");
  const out: RosterPlan = { from: { id: from.id, title: from.title, members: members.length }, to: plan, done: 0, undo: null };
  if (b.dry || !add.length) return out;
  const back = undoable(c, "studio.roster", `已加入 ${add.length} 筆`, { list: add, at: c.now });
  await commit(c, [
    st(c.db, "INSERT OR IGNORE INTO enrollments (member_id, course_id, state, at) SELECT j.value ->> 0, j.value ->> 1, 'ok', ? FROM json_each(?) j WHERE true", c.now, JSON.stringify(add)),
    audit(c, "series.roster", "series", id, `把「${from.title}」的 ${members.length} 位學員加進 ${plan.filter((p) => p.add).length} 門課`),
    back.stmt,
  ]);
  return { ...out, done: add.length, undo: back.undo };
}
/** 只拿掉這一次加的（之後他自己報名的不動）。 */
export async function undoRoster(c: Ctx, d: { list: [string, string][]; at: string }): Promise<void> {
  await st(c.db, "DELETE FROM enrollments WHERE at = ? AND order_id IS NULL AND EXISTS (SELECT 1 FROM json_each(?) j WHERE j.value ->> 0 = enrollments.member_id AND j.value ->> 1 = enrollments.course_id)", d.at, JSON.stringify(d.list)).run();
}

const HEADS = { courses: "寰宇課程", amway: "安麗官方資源", brands: "安麗品牌館" } as const;
/** 搬到別的專區：有系列的整個系列一起搬，才不會同一個系列拆在兩區；沒有系列的只搬那一張。 */
export async function moveZone(c: Ctx, b: { head?: unknown; ids?: unknown }): Promise<{ moved: number; undo: { id: string; label: string } }> {
  const cat = await c.catalog();
  const head = b.head as keyof typeof HEADS;
  const pick = (Array.isArray(b.ids) ? b.ids : []).flatMap((x) => cat.courses.get(String(x)) ?? []);
  if (!Object.hasOwn(HEADS, head) || !pick.length) return fail(400, "bad_input", "請選要搬的卡和專區");
  const series = new Set(pick.flatMap((x) => seriesOf(x)?.id ?? []));
  const list = cat.list.filter((x) => (pick.includes(x) || (x.series && series.has(x.series.id))) && x.head !== head);
  const back = undoable(c, "studio.zone", `已搬到${HEADS[head]}`, { list: list.map((x) => [x.id, x.head]) });
  const batch: Stmt[] = [...zoned(c, list.map((x) => [x.id, head])), audit(c, "zone.move", "zone", head, `${list.length} 張卡搬到${HEADS[head]}`), back.stmt, bump(c.db, "catalog")];
  await commit(c, batch);
  return { moved: list.length, undo: back.undo };
}
const zoned = (c: Ctx, list: readonly (readonly [string, string])[]): Stmt[] => [st(c.db, "UPDATE courses SET head = j.value ->> 1 FROM json_each(?) j WHERE courses.id = j.value ->> 0", JSON.stringify(list))];
export async function undoZone(c: Ctx, d: { list: [string, string][] }): Promise<void> {
  await commit(c, [...zoned(c, d.list), bump(c.db, "catalog")]);
}
