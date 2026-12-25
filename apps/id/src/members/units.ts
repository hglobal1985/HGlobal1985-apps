/** 組織：系統、中心、小組。清單的正本在這裡；改名只改一個地方，全部 App 跟著變。 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import { unitId } from "../../../../packages/member-kit/src/unit-id.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cleanText, must } from "./check.ts";
import { NONE, UNKNOWN } from "./fields.ts";
import { type Book, findUnit, placeBook, systemOfOurs, type UnitRow } from "./place.ts";

type Kind = UnitRow["kind"];
/** 可以新增的三種。寰宇總部只有一個，建立時就有了：可以改名、排順序，不能停用、不能併掉。 */
const KINDS: readonly string[] = ["system", "center", "group"];
const KIND_LABEL: Record<Kind, string> = { hq: "總部", system: "系統", center: "中心", group: "小組" };
export type UnitView = { id: string; kind: Kind; name: string; parent: string | null; active: boolean; hglobal: boolean; names: string[]; members: number; staff: number };
/** 不在清單上、會員自己打的（或搬家時對不上的）。 */
export type Loose = { kind: "system" | "center"; text: string; members: number };

export async function unitList(c: Ctx): Promise<{ units: UnitView[]; loose: Loose[] }> {
  const [units, names, bySystem, byUnit, staff, systemText, unitText] = await Promise.all([
    rows<UnitRow>(c.roster, "SELECT id, kind, name, parent, pos, active, hglobal, merged_into FROM units WHERE merged_into IS NULL ORDER BY pos, id"),
    rows<{ unit: string; name: string }>(c.roster, "SELECT unit, name FROM unit_names ORDER BY unit, name"),
    count(c, "SELECT system AS k, COUNT(*) AS n FROM persons WHERE system IS NOT NULL AND state = 'ok' AND registered = 1 GROUP BY system"),
    count(c, "SELECT unit AS k, COUNT(*) AS n FROM persons WHERE unit IS NOT NULL AND state = 'ok' AND registered = 1 GROUP BY unit"),
    count(c, "SELECT unit AS k, COUNT(DISTINCT member_id) AS n FROM roles WHERE unit <> '' GROUP BY unit"),
    count(c, "SELECT system_text AS k, COUNT(*) AS n FROM persons WHERE system_text IS NOT NULL AND state = 'ok' GROUP BY system_text"),
    count(c, "SELECT unit_text AS k, COUNT(*) AS n FROM persons WHERE unit_text IS NOT NULL AND state = 'ok' GROUP BY unit_text"),
  ]);
  const loose = (kind: Loose["kind"], m: Map<string, number>): Loose[] => [...m].filter(([text]) => text !== NONE && text !== UNKNOWN).map(([text, members]) => ({ kind, text, members }));
  return {
    units: units.map((u) => ({ id: u.id, kind: u.kind, name: u.name, parent: u.parent, active: u.active === 1, hglobal: u.hglobal === 1, names: names.filter((n) => n.unit === u.id && n.name !== u.name).map((n) => n.name), members: (u.kind === "system" ? bySystem : byUnit).get(u.id) ?? 0, staff: staff.get(u.id) ?? 0 })),
    loose: [...loose("system", systemText), ...loose("center", unitText)].sort((a, b) => b.members - a.members),
  };
}
const count = async (c: Ctx, sql: string): Promise<Map<string, number>> => new Map((await rows<{ k: string; n: number }>(c.roster, sql)).map((x) => [x.k, x.n]));

const nameOf = (kind: Kind, raw: unknown): string => {
  const v = must(KIND_LABEL[kind], "name", cleanText(raw ?? "", 50)) as string | null;
  if (!v) return fail(422, "invalid_field", `${KIND_LABEL[kind]}要有名字`, { field: "name", reason: "required" });
  return v === NONE || v === UNKNOWN ? fail(422, "invalid_field", `不可以叫「${v}」`, { field: "name", reason: "reserved" }) : v;
};
const mustUnit = (b: Book, id: unknown): UnitRow => {
  const u = b.units.get(String(id ?? ""));
  return u && !u.merged_into ? u : fail(404, "not_found", "找不到這個單位");
};
/** 這個寫法已經是別的單位的：不可以重複，不然打字時分不出來。 */
const free = (b: Book, kind: Kind, name: string, own: string | null): void => {
  // 會員填中心時，中心和總部的名字一起找，所以這兩種也不可以同名
  const other = findUnit(b, kind, name) ?? (kind === "center" ? findUnit(b, "hq", name) : kind === "hq" ? findUnit(b, "center", name) : null);
  if (other && other.id !== own) fail(409, "same_name", `「${name}」已經是「${other.name}」的名字或其他寫法`);
};

export type UnitInput = { id?: unknown; kind?: unknown; name?: unknown; names?: unknown; parent?: unknown; active?: unknown; hglobal?: unknown };
/** 新增或修改。改名：編號不變，舊名字留著當其他寫法，打舊名字一樣找得到。 */
export async function unitSave(c: Ctx, v: UnitInput, who: Who): Promise<{ batch: string | null; members: string[]; id: string }> {
  const b = await placeBook(c);
  const old = v.id ? mustUnit(b, v.id) : null;
  const kind = (old?.kind ?? (KINDS.includes(v.kind as string) ? v.kind : fail(422, "invalid_field", "要選系統、中心或小組"))) as Kind;
  const name = v.name === undefined && old ? old.name : nameOf(kind, v.name);
  free(b, kind, name, old?.id ?? null);
  const w = new Work(c, "unit.save", who);
  const id = old?.id ?? newId(b, kind, name);
  const parent = v.parent === undefined ? (old?.parent ?? (kind === "center" ? (systemOfOurs(b) ?? "hq") : "hq")) : v.parent ? mustUnit(b, v.parent).id : "hq";
  if (kind !== "hq" && parent === id) fail(422, "invalid_field", "不能放在自己下面");
  const next = { name, parent: kind === "hq" ? null : parent, active: v.active === undefined || kind === "hq" ? (old?.active ?? 1) : v.active ? 1 : 0, hglobal: kind !== "system" ? 0 : v.hglobal === undefined ? (old?.hglobal ?? 0) : v.hglobal ? 1 : 0 };
  // set 會把手上那一份改成新的，舊的名字先記下來
  const was = old && { name: old.name, hglobal: old.hglobal };
  if (old) w.set(null, "units", { id }, old as unknown as Row, { ...next, updated_at: c.at });
  else w.add(null, "units", { id }, { kind, ...next, pos: Math.max(0, ...[...b.units.values()].filter((u) => u.kind === kind).map((u) => u.pos)) + 1, merged_into: null, created_at: c.at, updated_at: c.at });
  await writings(w, b, kind, id, [name, ...(was && was.name !== name ? [was.name] : []), ...(Array.isArray(v.names) ? v.names.map((n) => nameOf(kind, n)) : [])], Array.isArray(v.names));
  w.tellApps("unit", null, id);
  // 名片上有單位的名字、「是不是寰宇」會跟著系統變：這些人的名片都要更新
  if (was && (was.name !== name || was.hglobal !== next.hglobal)) {
    const column = kind === "system" ? "system" : "unit";
    const who2 = await rows<{ id: string }>(c.roster, `SELECT id FROM persons WHERE ${column} = ? AND state <> 'gone'`, id);
    for (const p of who2) w.touch(p.id, kind === "system" ? "education_system" : "education_center", ...(was.hglobal !== next.hglobal ? ["hglobal"] : []));
  }
  return { ...(await w.save()), id };
}
/** 編號由名字算出來；剛好有人用過（改過名的），後面加數字。 */
function newId(b: Book, kind: Kind, name: string): string {
  const base = unitId(kind, name);
  for (let i = 1; ; i++) if (!b.units.has(i === 1 ? base : `${base}-${i}`)) return i === 1 ? base : `${base}-${i}`;
}
/** 這個單位的每一種寫法。whole＝給的是整份（沒給的拿掉）；不然只加不刪。 */
async function writings(w: Work, b: Book, kind: Kind, id: string, names: string[], whole: boolean): Promise<void> {
  const now = await rows<{ norm: string; name: string }>(w.c.roster, "SELECT norm, name FROM unit_names WHERE unit = ? AND kind = ?", id, kind);
  const want = new Map(names.map((n) => [norm(n), n]));
  for (const [key, name] of want) {
    free(b, kind, name, id);
    if (!now.some((n) => n.norm === key)) w.add(null, "unit_names", { kind, norm: key }, { unit: id, name });
  }
  if (whole) for (const n of now) if (!want.has(n.norm)) w.drop(null, "unit_names", { kind, norm: n.norm }, { unit: id, name: n.name });
}

/** 排順序：照送來的順序。 */
export async function unitOrder(c: Ctx, ids: string[], who: Who): Promise<{ batch: string | null; members: string[] }> {
  const b = await placeBook(c);
  const w = new Work(c, "unit.save", who);
  ids.forEach((id, i) => {
    const u = b.units.get(id);
    if (u) w.set(null, "units", { id }, u as unknown as Row, { pos: i + 1 });
  });
  w.tellApps("unit", null);
  return w.save();
}

/** 把 from 併進 to：這裡的會員、職務、協助範圍、等待中的審核全部跟著過去。 */
export async function unitMerge(c: Ctx, fromId: unknown, toId: unknown, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const b = await placeBook(c);
  const [from, to] = [mustUnit(b, fromId), mustUnit(b, toId)];
  if (from.kind === "hq") return fail(422, "invalid_field", "寰宇總部不能併掉");
  if (from.id === to.id || from.kind !== to.kind) return fail(422, "invalid_field", "請選另一個同樣種類的單位");
  const w = new Work(c, "unit.merge", who);
  const column = from.kind === "system" ? "system" : "unit";
  const people = await rows<{ id: string } & Row>(c.roster, `SELECT id, ${column} FROM persons WHERE ${column} = ?`, from.id);
  w.setAll("persons", "id", people, { [column]: to.id }, (p) => p.id);
  if (from.kind !== "system") await staffMoves(w, from.id, to.id);
  const [requests, children, names, chained] = await Promise.all([
    rows<{ id: string; member_id: string } & Row>(c.roster, "SELECT id, member_id, unit, value FROM requests WHERE unit = ? AND state = 'waiting'", from.id),
    rows<{ id: string } & Row>(c.roster, "SELECT id, parent FROM units WHERE parent = ?", from.id),
    rows<{ norm: string; name: string }>(c.roster, "SELECT norm, name FROM unit_names WHERE unit = ?", from.id),
    rows<{ id: string } & Row>(c.roster, "SELECT id, merged_into FROM units WHERE merged_into = ?", from.id),
  ]);
  w.setAll("requests", "id", requests.filter((r) => r.value === from.id), { unit: to.id, value: to.id }, (r) => r.member_id);
  w.setAll("requests", "id", requests.filter((r) => r.value !== from.id), { unit: to.id }, (r) => r.member_id);
  w.setAll("units", "id", children, { parent: to.id }, () => null);
  w.setAll("units", "id", chained, { merged_into: to.id }, () => null);
  for (const n of names) w.set(null, "unit_names", { kind: from.kind, norm: n.norm }, { unit: from.id }, { unit: to.id });
  w.set(null, "units", { id: from.id }, from as unknown as Row, { merged_into: to.id, active: 0, updated_at: c.at });
  for (const p of people) w.touch(p.id, from.kind === "system" ? "education_system" : "education_center");
  w.tellApps("unit", null, from.id);
  return w.save();
}
/** 職務、協助範圍：負責 from 的，改成負責 to（本來就有的不重複）。 */
async function staffMoves(w: Work, from: string, to: string): Promise<void> {
  const [roles, helpers] = await Promise.all([
    rows<{ member_id: string; role: string; unit: string; at: string; by_id: string | null }>(w.c.roster, "SELECT member_id, role, unit, at, by_id FROM roles WHERE role IN ('reviewer', 'president', 'course', 'sound', 'ticket', 'activity') AND unit IN (?, ?)", from, to),
    rows<{ member_id: string; scope: string; target: string; label: string | null; at: string; by_id: string | null }>(w.c.roster, "SELECT member_id, scope, target, label, at, by_id FROM helpers WHERE scope = 'center' AND target IN (?, ?)", from, to),
  ]);
  for (const r of roles.filter((x) => x.unit === from)) {
    const { member_id, role, unit, ...rest } = r;
    w.drop(member_id, "roles", { member_id, role, unit }, rest as Row);
    if (!roles.some((x) => x.member_id === member_id && x.role === role && x.unit === to)) w.add(member_id, "roles", { member_id, role, unit: to }, rest as Row);
    w.touch(member_id);
  }
  for (const h of helpers.filter((x) => x.target === from)) {
    const { member_id, scope, target, ...rest } = h;
    w.drop(member_id, "helpers", { member_id, scope, target }, rest as Row);
    if (!helpers.some((x) => x.member_id === member_id && x.target === to)) w.add(member_id, "helpers", { member_id, scope, target: to }, rest as Row);
  }
}

/** 會員打的「○○」就是清單上的這一個：以後打一樣的字也認得，已經打過的人一起改過來。 */
export async function unitAdopt(c: Ctx, kindRaw: unknown, textRaw: unknown, toId: unknown, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const kind = kindRaw === "system" || kindRaw === "center" ? kindRaw : fail(422, "invalid_field", "要選系統或中心");
  const text = String(textRaw ?? "");
  const b = await placeBook(c);
  const to = mustUnit(b, toId);
  if (to.kind !== kind) return fail(422, "invalid_field", "請選另一個同樣種類的單位");
  const w = new Work(c, "unit.merge", who);
  await writings(w, b, kind, to.id, [nameOf(kind, text)], false);
  const [column, textColumn] = kind === "system" ? ["system", "system_text"] : ["unit", "unit_text"];
  const people = await rows<{ id: string } & Record<string, SqlValue>>(c.roster, `SELECT id, ${column}, ${textColumn} FROM persons WHERE ${textColumn} = ?`, text);
  w.setAll("persons", "id", people, { [column]: to.id, [textColumn]: null }, (p) => p.id);
  for (const p of people) w.touch(p.id, kind === "system" ? "education_system" : "education_center");
  return w.save();
}
