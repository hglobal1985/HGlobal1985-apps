/** 停用、恢復、強制登出，還有刪除帳號要拿掉哪些東西（怎麼刪、怎麼回來在 leave.ts）。登入一起收掉，全部走 auth/logins.ts 的 endAll，不會漏一種。 */
import { NEW_NAME } from "../../../../packages/shared/src/member.ts";
import { endAll } from "../auth/logins.ts";
import type { Cell } from "../../../../packages/shared/src/backup-io.ts";
import type { Ctx } from "../env.ts";
import { cardsChanged, type Who } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { both, event, note, row, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { TABLES } from "../tables.ts";
import { mustPerson, type Person } from "./person.ts";

/** 系統至少要有一位超級管理員，不然沒有人進得了後台。 */
export async function keepOneSuper(c: Ctx, member: string): Promise<void> {
  const r = await row<{ n: number }>(c.roster, "SELECT COUNT(DISTINCT r.member_id) AS n FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.role = 'super_admin' AND r.member_id <> ? AND p.state = 'ok'", member);
  if (!r?.n) return fail(409, "last_super_admin", "系統至少要保留一位超級管理員，請先把角色交給其他人。");
}
export const isSuperAdmin = (x: Person): boolean => x.roles.some((r) => r.role === "super_admin");
/** 別人的帳號才可以；自己的走自己的路。 */
export async function other(c: Ctx, id: string, who: Who): Promise<Person> {
  if (id === who.by) return fail(409, "self", "不能停用或刪除自己的帳號");
  const x = await mustPerson(c, id);
  if (isSuperAdmin(x)) await keepOneSuper(c, id);
  return x;
}

/** 停用：馬上全部登出，再也登不進來；資料都留著，隨時可以恢復。 */
export async function turnOff(c: Ctx, id: string, why: string | null, who: Who): Promise<{ members: string[] }> {
  const x = await other(c, id, who);
  if (x.p.state === "off") return { members: [] };
  const end = endAll(c, id, "off");
  await both(
    c, "off",
    [st("INSERT INTO suspensions (id, member_id, why, at, by_id) VALUES (?, ?, ?, ?, ?)", newUuid(c.now.getTime()), id, why, c.at, who.by), ...end.vault],
    [st("UPDATE persons SET state = 'off' WHERE id = ?", id), ...end.roster, event(c, "off", id), ...cardsChanged(c, [id], [], who.app), note(c, "person.off", id, who.by, who.app, why ? { why } : undefined)],
  );
  return { members: [id] };
}
export async function turnOn(c: Ctx, id: string, who: Who): Promise<{ members: string[] }> {
  const x = await mustPerson(c, id);
  if (x.p.state === "ok") return { members: [] };
  await both(
    c, "on", [st("UPDATE suspensions SET ended_at = ?, ended_by = ? WHERE member_id = ? AND ended_at IS NULL", c.at, who.by, id)],
    [st("UPDATE persons SET state = 'ok' WHERE id = ?", id), event(c, "on", id), ...cardsChanged(c, [id], [], who.app), note(c, "person.on", id, who.by, who.app)],
  );
  return { members: [id] };
}
/** 強制登出：每一台裝置都登出，他可以馬上再登入。 */
export async function signOutAll(c: Ctx, id: string, who: Who): Promise<{ members: string[] }> {
  await mustPerson(c, id);
  const end = endAll(c, id, "forced");
  await both(c, "signout", end.vault, [...end.roster, note(c, "person.signout", id, who.by, who.app)]);
  return { members: [id] };
}

/** 空殼：編號和名字以外都清空。 */
const EMPTY = {
  state: "gone", short: null, avatar: null, avatar_key: null, avatar_from: null, country: null, identity: null, passed: 0, passed_by: null, system: null, system_text: null, unit: null, unit_text: null, rank_own: null, badge_set: null,
  titles_json: "[]", founder: 0, since: null, number_unknown: 0, indexable: 0, invited_by: null, setup_at: null, notice_ver: null,
};
/** 名字留大家本來看到的那一個（display）：沒有本名的人，登入帳號帶來的信箱、電話不會留下來。 */
export const BLANK_PERSON = `name = display, ${Object.entries(EMPTY).map(([k, v]) => `${k} = ${v === null ? "NULL" : typeof v === "number" ? v : `'${v}'`}`).join(", ")}, ver = ver + 1, updated_at = ?`;
/** 同一件事，對象是備份檔裡的那一筆（backup/scrub.ts）。 */
export function shellOf(p: Record<string, unknown>): Record<string, Cell> {
  const [legal, name] = [String(p.legal_name ?? "").trim(), String(p.name ?? "").trim()];
  const shown = p.registered === 0 ? name : legal || (!name || /.@.+\../.test(name) || /\d{8}/.test(name) ? NEW_NAME : [...name].slice(0, 30).join(""));
  return { ...EMPTY, name: shown };
}
/** 照 tables.ts 登記的做法：整筆刪掉、那一欄清空，或留著。變更紀錄留著「做過什麼」，內容清掉。重做一次也沒關係（還原備份以後會再做一次）。 */
export function goneWork(db: "roster" | "vault", members: readonly string[]): Stmt[] {
  const ids = JSON.stringify(members);
  const of = (sql: string): Stmt => st(`${sql} IN (SELECT value FROM json_each(?))`, ids);
  const list = Object.entries(TABLES[db]).flatMap(([tbl, rule]) =>
    Object.entries(rule.members ?? {}).flatMap(([col, m]) => {
      if (tbl === "persons" && col !== "invited_by") return [];
      return m.gone === "delete" ? [of(`DELETE FROM ${tbl} WHERE ${col}`)] : m.gone === "blank" ? [of(`UPDATE ${tbl} SET ${col} = NULL WHERE ${col}`)] : [];
    }),
  );
  if (db === "vault") return [...list, st("DELETE FROM merge_rows WHERE merge IN (SELECT m.id FROM json_each(?1) j JOIN merges m ON m.kept = j.value UNION SELECT m.id FROM json_each(?1) j JOIN merges m ON m.dropped = j.value)", ids)];
  return [
    // 填他當上手的人：留下打的字，不再指到這個人
    of("UPDATE uplines SET state = 'text' WHERE state = 'linked' AND target_id"),
    ...list,
    of("UPDATE changes SET old_json = NULL, new_json = NULL, row_json = '{}' WHERE member_id"),
    of("DELETE FROM dist_numbers WHERE dist"), of("DELETE FROM dists WHERE id"),
  ];
}
