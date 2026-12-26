/** 停用、恢復、強制登出、刪除帳號。登入一起收掉，全部走 auth/logins.ts 的 endAll，不會漏一種。 */
import { endAll } from "../auth/logins.ts";
import { rememberGone } from "../backup/store.ts";
import type { Ctx } from "../env.ts";
import { cardsChanged, type Who, Work } from "../lib/changes.ts";
import { newUuid } from "../lib/crypto.ts";
import { both, event, note, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { TABLES } from "../tables.ts";
import { unbindWork } from "./couples.ts";
import { hookWork } from "./hooks.ts";
import { loadPerson, mustPerson, type Person } from "./person.ts";

/** 系統至少要有一位超級管理員，不然沒有人進得了後台。 */
export async function keepOneSuper(c: Ctx, member: string): Promise<void> {
  const r = await row<{ n: number }>(c.roster, "SELECT COUNT(DISTINCT r.member_id) AS n FROM roles r CROSS JOIN persons p ON p.id = r.member_id WHERE r.role = 'super_admin' AND r.member_id <> ? AND p.state = 'ok'", member);
  if (!r?.n) return fail(409, "last_super_admin", "系統至少要保留一位超級管理員，請先把角色交給其他人。");
}
const isSuperAdmin = (x: Person): boolean => x.roles.some((r) => r.role === "super_admin");
/** 別人的帳號才可以；自己的走自己的路。 */
async function other(c: Ctx, id: string, who: Who): Promise<Person> {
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

/**
 * 刪除帳號：馬上生效。名字、電話、登入方式全部拿掉；同一個 LINE／Google 之後再來就是新會員。
 * 只留一列空殼（編號還在，紀錄才查得到「做過什麼」），和一份「刪除名單」：備份還原以後照著再刪一次。
 */
export async function erase(c: Ctx, id: string, who: Who): Promise<{ members: string[] }> {
  const x = who.by === id ? await mustPerson(c, id) : await other(c, id, who);
  if (who.by === id && isSuperAdmin(x)) await keepOneSuper(c, id);
  // 先解除夫妻：配偶的獎銜、編號要回到自己的；配偶會收到通知
  const mate = x.mate ? await mustPerson(c, x.mate.id) : null;
  if (mate) {
    const w = new Work(c, "me.uncouple", who);
    await unbindWork(w, x, mate);
    await w.save();
  }
  // 以前併進來的空殼一起刪
  const shells = (await rows<{ id: string }>(c.roster, "SELECT id FROM persons WHERE merged_into = ?", id)).map((p) => p.id);
  const all = [id, ...shells];
  const end = endAll(c, id, "deleted");
  const files = (await rows<{ k: string | null }>(c.roster, "SELECT avatar_key AS k FROM persons WHERE id = ? UNION SELECT icon_key FROM social_links WHERE member_id = ?", id, id)).flatMap((f) => (f.k ? [f.k] : []));
  await both(
    c, "gone",
    [...end.vault, ...goneWork("vault", all), ...all.map((m) => st("INSERT INTO deletions (id, member_id, state, at, due_at, done_at, by_id, app) SELECT ?1, ?2, 'done', ?3, ?3, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM deletions WHERE member_id = ?2 AND state = 'done')", newUuid(c.now.getTime()), m, c.at, who.by, who.app))],
    [
      // 通知舊接法的 App 要排在「用過哪款 App」刪掉以前
      ...hookWork(c, [id], "member.deleted"), ...end.roster,
      ...goneWork("roster", all), st("DELETE FROM persons WHERE merged_into = ?", id),
      st(`UPDATE persons SET ${BLANK_PERSON} WHERE id = ?`, c.at, id), event(c, "deleted", id), note(c, who.by === id ? "me.gone" : "person.gone", id, who.by, who.app),
    ],
  );
  // 刪除名單在檔案桶另外留一份：哪一天從舊備份放回來，照這份再刪一次
  if (c.env.FILES) c.after(rememberGone(c, all));
  if (files.length && c.env.FILES) c.after(c.env.FILES.delete(files));
  return { members: mate ? [id, mate.p.id] : [id] };
}
/** 空殼：只剩編號，什麼個人資料都沒有。 */
const BLANK_PERSON = `state = 'gone', name = '已刪除的會員', short = NULL, legal_name = NULL, avatar = NULL, avatar_key = NULL, avatar_from = NULL, country = NULL, identity = NULL, passed = 0, passed_by = NULL,
  system = NULL, system_text = NULL, unit = NULL, unit_text = NULL, rank_own = NULL, badge_set = NULL, titles_json = '[]', founder = 0, since = NULL, number_unknown = 0, indexable = 0, invited_by = NULL, setup_at = NULL, notice_ver = NULL, ver = ver + 1, updated_at = ?`;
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
