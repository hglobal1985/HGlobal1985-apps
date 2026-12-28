/**
 * 職務：誰有、指派、拿掉。超級管理員和總部秘書管中心的職務（秘書不能動總部的那兩種）；
 * 會長、總編輯只管自己中心的人（誰能給誰寫在 shared 的 grantable）。
 */
import type { RoleHolder } from "../../../../packages/shared/src/id-api.ts";
import { type Grant, ROLE_CODES, ROLE_LABEL, type RoleCode } from "../../../../packages/shared/src/member.ts";
import { chiefHere } from "../roster/card.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { noNameMark, noNameSql } from "./names.ts";
import { mustPerson } from "./person.ts";
import { placeBook, unitAt } from "./place.ts";
import { settingsOf } from "./settings.ts";
import { keepOneSuper } from "./state.ts";
export type { RoleHolder };

const HQ: readonly RoleCode[] = ["super_admin", "secretary"];
type R = { member_id: string; role: RoleCode; unit: string; at: string; by_name: string | null; name: string; no_name: number; avatar: string | null; state: string; center: string | null };

type Can = { role: RoleCode; label: string; hq: boolean };
export type RoleList = { list: RoleHolder[]; missing: number; can: Can[]; /** 只能管這幾個中心；null＝全部。 */ units: string[] | null; chiefMax: number };

/** 有職務的人；沒寫負責哪個中心的排最前面，提醒補上。會長、總編輯只看得到自己中心的。 */
export async function roleList(c: Ctx, boss: Grant): Promise<RoleList> {
  const [b, list, set] = await Promise.all([
    placeBook(c),
    rows<R>(c.roster, `SELECT r.member_id, r.role, r.unit, r.at, z.display AS by_name, p.display AS name, ${noNameSql("p")} AS no_name, p.avatar, p.state, p.unit AS center FROM roles r CROSS JOIN persons p ON p.id = r.member_id LEFT JOIN persons z ON z.id = r.by_id WHERE p.state <> 'gone' AND ${chiefHere("r")} ORDER BY r.member_id`),
    settingsOf(c),
  ]);
  const people = new Map<string, RoleHolder>();
  let missing = 0;
  for (const r of list) {
    if (boss.units && !boss.units.includes(r.unit)) continue;
    const x = people.get(r.member_id) ?? { id: r.member_id, name: r.name, ...noNameMark(r.no_name), avatar: r.avatar, center: unitAt(b, r.center)?.name ?? null, off: r.state === "off", roles: [] };
    const unit = unitAt(b, r.unit || null);
    if (!r.unit && !HQ.includes(r.role)) missing++;
    x.roles.push({ role: r.role, label: ROLE_LABEL[r.role], unit: r.unit || null, unitName: unit?.name ?? null, at: r.at, by: r.by_name });
    people.set(r.member_id, x);
  }
  const lacks = (x: RoleHolder): number => Number(x.roles.some((r) => !r.unit && !HQ.includes(r.role)));
  const top = (x: RoleHolder): number => Math.min(...x.roles.map((r) => ROLE_CODES.indexOf(r.role)));
  return {
    list: [...people.values()].sort((a, b2) => lacks(b2) - lacks(a) || top(a) - top(b2) || a.name.localeCompare(b2.name, "zh-Hant")), missing,
    can: boss.roles.map((role) => ({ role, label: ROLE_LABEL[role], hq: HQ.includes(role) })), units: boss.units, chiefMax: set.chief_max,
  };
}

/** 指派（on）或拿掉一個職務。unit＝負責哪個中心；總部的兩種不用。 */
export async function roleSet(c: Ctx, boss: Grant, v: { member: unknown; role: unknown; unit: unknown; on: boolean }, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const role = ROLE_CODES.find((r) => r === v.role) ?? fail(422, "invalid_field", "沒有這個職務");
  const hq = HQ.includes(role);
  if (!boss.roles.includes(role)) return fail(403, "forbidden", hq ? "只有超級管理員可以指派總部的職務" : `${ROLE_LABEL[role]}要由${role === "president" ? "總部" : "會長或總部"}指派`);
  // 會長、總編輯：只能動自己那個中心的
  if (boss.units && !boss.units.includes(String(v.unit ?? ""))) return fail(403, "forbidden", "只能指派你自己中心的職務");
  const x = await mustPerson(c, v.member);
  if (v.on && (x.p.state !== "ok" || x.p.registered !== 1)) return fail(409, "not_member", "他還沒有註冊，或帳號停用中，不能指派職務");
  const book = await placeBook(c);
  const unit = hq ? null : unitAt(book, String(v.unit ?? "") || null);
  if (!hq && v.on && (!unit || unit.kind !== "center" || unit.active !== 1)) return fail(422, "invalid_field", "請選負責哪一個中心", { field: "unit", reason: "required" });
  if (v.on && boss.units && x.p.unit !== unit!.id) return fail(403, "forbidden", "他不是你這個中心的會員");
  if (role === "super_admin" && !v.on) await keepOneSuper(c, x.p.id);
  const w = new Work(c, "role.set", who);
  // 拿掉的時候，也要拿得掉以前沒寫中心、或中心已經併掉的那一筆
  const key = { member_id: x.p.id, role, unit: hq ? "" : v.on ? unit!.id : String(v.unit ?? "") };
  const [now] = await rows<{ at: string; by_id: string | null }>(c.roster, "SELECT at, by_id FROM roles WHERE member_id = ? AND role = ? AND unit = ?", key.member_id, key.role, key.unit);
  if (v.on === !!now) return { batch: null, members: [] };
  if (v.on && role === "chief") await chiefRoom(c, x.p, unit!.id);
  if (v.on) {
    w.add(x.p.id, "roles", key, { at: c.at, by_id: who.by });
    // 補上中心：以前沒寫中心的那一筆就不用了
    const [blank] = hq ? [] : await rows<{ at: string; by_id: string | null }>(c.roster, "SELECT at, by_id FROM roles WHERE member_id = ? AND role = ? AND unit = ''", x.p.id, role);
    if (blank) w.drop(x.p.id, "roles", { ...key, unit: "" }, blank as Row);
  } else w.drop(x.p.id, "roles", key, now as unknown as Row);
  w.touch(x.p.id);
  w.tellApps("role", x.p.id);
  return w.save();
}

/** 總編輯要是那個中心自己的人（換中心就收回），而且每個中心有人數上限（超級管理員可以改）。 */
async function chiefRoom(c: Ctx, p: { id: string; unit: string | null; identity: string | null }, unit: string): Promise<void> {
  if (p.unit !== unit || (p.identity ?? "business") !== "business") return fail(409, "not_in_center", "總編輯要是那個中心的會員");
  const [{ n }, { chief_max }] = await Promise.all([
    rows<{ n: number }>(c.roster, `SELECT COUNT(*) AS n FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.role = 'chief' AND r.unit = ? AND r.member_id <> ? AND p.state = 'ok' AND ${chiefHere("r")}`, unit, p.id).then((x) => x[0]!),
    settingsOf(c),
  ]);
  if (n >= chief_max) return fail(409, "chief_full", `這個中心已經有 ${n} 位總編輯了（最多 ${chief_max} 位），要先拿掉一位`);
}
