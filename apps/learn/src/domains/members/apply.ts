/**
 * 名冊說兩個帳號合併了、一個帳號刪除了：行動大學的資料怎麼跟著改。
 * 平常每分鐘跟上名冊（follow.ts）、還原備份以後（ops/backup/restore.ts）用同一份。重做一次也不會壞。
 */
import type { Base } from "../../kernel/base.ts";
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
}
