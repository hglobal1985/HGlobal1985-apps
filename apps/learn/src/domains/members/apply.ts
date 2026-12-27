/**
 * 名冊說兩個帳號合併了、一個帳號刪除了：行動大學的資料怎麼跟著改。
 * 平常每分鐘跟上名冊（follow.ts）、還原備份以後（ops/backup/restore.ts）用同一份。重做一次也不會壞。
 */
import { awayChanged } from "../../kernel/away.ts";
import type { Base } from "../../kernel/base.ts";
import { st, write } from "../../kernel/db.ts";
import { allDomains } from "../../kernel/domain.ts";
import { allTables, mergeKey, mergeMember, removeMember } from "../../kernel/tables.ts";
import { iso } from "../../shared.ts";

/** from 併進 to：先照登記的資料表搬，再讓每一區收尾。 */
export async function joinMember(b: Base, from: string, to: string): Promise<void> {
  await mergeMember(b.env, allTables(), from, to, mergeKey(from, to), iso(Date.now()));
  for (const d of allDomains()) await d.merged?.(b, from, to);
}
/** 刪除帳號：每一區先收尾（他的東西還在，才知道哪些數字要重算），再照登記的資料表拿掉。 */
export async function eraseMember(b: Base, id: string): Promise<void> {
  for (const d of allDomains()) await d.gone?.(b, id);
  await removeMember(b.env, allTables(), id);
  awayChanged(b);
}
/** 他按了刪除，還在可以回來的期限內：什麼都不刪，只是別人看不到。期限到了會員中心會再說「永久清除」，那時才刪（eraseMember）。 */
export async function hideMember(b: Base, id: string, at: string): Promise<void> {
  await write(b.db, [st(b.db, "INSERT INTO away (member_id, at) VALUES (?1, ?2) ON CONFLICT(member_id) DO UPDATE SET at = ?2", id, at)]);
  awayChanged(b);
  for (const d of allDomains()) await d.left?.(b, id);
}
/** 行動大學自己記的權限：是管理員刪掉他的，回來時和職務一樣不自動恢復，要重新給。 */
const POWERS = [["db", "course_editors", "member_id"], ["db", "course_helpers", "member_id"], ["db", "reviewer_rules", "member_id"], ["chat", "chat_secretaries", "sub"]] as const;
/** 他回來了：全部恢復原樣。bare＝當初是管理員刪掉的，權限不恢復。 */
export async function returnMember(b: Base, id: string, bare: boolean): Promise<void> {
  if (bare) for (const [db, table, col] of POWERS) await write(b[db], [st(b[db], `DELETE FROM ${table} WHERE ${col} = ?`, id)]);
  await write(b.db, [st(b.db, "DELETE FROM away WHERE member_id = ?", id)]);
  awayChanged(b);
  for (const d of allDomains()) await d.back?.(b, id);
}
