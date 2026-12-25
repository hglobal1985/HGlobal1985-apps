/** 職務（八種）：誰有、指派、拿掉。只有超級管理員和總部秘書可以指派；祕書不能動總部的那兩種。 */
import { ROLE_CODES, ROLE_LABEL, type RoleCode } from "../../../../packages/shared/src/member.ts";
import type { Ctx } from "../env.ts";
import { type Row, type Who, Work } from "../lib/changes.ts";
import { rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { mustPerson } from "./person.ts";
import { placeBook, unitAt } from "./place.ts";
import { keepOneSuper } from "./state.ts";

const HQ: readonly RoleCode[] = ["super_admin", "secretary"];
export type RoleHolder = { id: string; name: string; avatar: string | null; center: string | null; off: boolean; roles: { role: RoleCode; label: string; unit: string | null; unitName: string | null; at: string; by: string | null }[] };
type R = { member_id: string; role: RoleCode; unit: string; at: string; by_name: string | null; name: string; avatar: string | null; state: string; center: string | null };

/** 有職務的人；沒寫負責哪個中心的排最前面，提醒補上。 */
export async function roleList(c: Ctx): Promise<{ list: RoleHolder[]; missing: number; can: { role: RoleCode; label: string; hq: boolean }[] }> {
  const [b, list] = await Promise.all([
    placeBook(c),
    rows<R>(c.roster, "SELECT r.member_id, r.role, r.unit, r.at, z.display AS by_name, p.display AS name, p.avatar, p.state, p.unit AS center FROM roles r CROSS JOIN persons p ON p.id = r.member_id LEFT JOIN persons z ON z.id = r.by_id WHERE p.state <> 'gone' ORDER BY r.member_id"),
  ]);
  const people = new Map<string, RoleHolder>();
  let missing = 0;
  for (const r of list) {
    const x = people.get(r.member_id) ?? { id: r.member_id, name: r.name, avatar: r.avatar, center: unitAt(b, r.center)?.name ?? null, off: r.state === "off", roles: [] };
    const unit = unitAt(b, r.unit || null);
    if (!r.unit && !HQ.includes(r.role)) missing++;
    x.roles.push({ role: r.role, label: ROLE_LABEL[r.role], unit: r.unit || null, unitName: unit?.name ?? null, at: r.at, by: r.by_name });
    people.set(r.member_id, x);
  }
  const lacks = (x: RoleHolder): number => Number(x.roles.some((r) => !r.unit && !HQ.includes(r.role)));
  const top = (x: RoleHolder): number => Math.min(...x.roles.map((r) => ROLE_CODES.indexOf(r.role)));
  return { list: [...people.values()].sort((a, b2) => lacks(b2) - lacks(a) || top(a) - top(b2) || a.name.localeCompare(b2.name, "zh-Hant")), missing, can: ROLE_CODES.map((role) => ({ role, label: ROLE_LABEL[role], hq: HQ.includes(role) })) };
}

/** 指派（on）或拿掉一個職務。unit＝負責哪個中心；總部的兩種不用。 */
export async function roleSet(c: Ctx, boss: { super: boolean }, v: { member: unknown; role: unknown; unit: unknown; on: boolean }, who: Who): Promise<{ batch: string | null; members: string[] }> {
  const role = ROLE_CODES.find((r) => r === v.role) ?? fail(422, "invalid_field", "沒有這個職務");
  const hq = HQ.includes(role);
  if (hq && !boss.super) return fail(403, "forbidden", "只有超級管理員可以指派總部的職務");
  const x = await mustPerson(c, v.member);
  if (v.on && (x.p.state !== "ok" || x.p.registered !== 1)) return fail(409, "not_member", "他還沒有註冊，或帳號停用中，不能指派職務");
  const book = await placeBook(c);
  const unit = hq ? null : unitAt(book, String(v.unit ?? "") || null);
  if (!hq && v.on && (!unit || unit.kind !== "center" || unit.active !== 1)) return fail(422, "invalid_field", "請選負責哪一個中心", { field: "unit", reason: "required" });
  if (role === "super_admin" && !v.on) await keepOneSuper(c, x.p.id);
  const w = new Work(c, "role.set", who);
  // 拿掉的時候，也要拿得掉以前沒寫中心、或中心已經併掉的那一筆
  const key = { member_id: x.p.id, role, unit: hq ? "" : v.on ? unit!.id : String(v.unit ?? "") };
  const [now] = await rows<{ at: string; by_id: string | null }>(c.roster, "SELECT at, by_id FROM roles WHERE member_id = ? AND role = ? AND unit = ?", key.member_id, key.role, key.unit);
  if (v.on === !!now) return { batch: null, members: [] };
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
