/** 改檔案：誰看得到、收進回收桶、拿回來。誰可以改由呼叫的人先確認好（quota.ts 的 levelLocked、see.ts 的 mayEdit）。 */
import { DEPOT, type LevelChoice, isChatFolder } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { bump } from "../../kernel/versions.ts";
import { loud, tellLater } from "./save.ts";

const LIST = "IN (SELECT value FROM json_each(?))";
/** 這些檔案一起改成同一個權限（只動這位主人的、還在的）；回改了幾個。 */
export async function setLevel(b: Base, owner: string, ids: readonly string[], to: LevelChoice): Promise<number> {
  const list = await rows<{ id: string; folder_id: string; told: number }>(b.db, `SELECT id, folder_id, told FROM locker_files WHERE owner_id = ? AND id ${LIST} AND deleted_at IS NULL`, owner, JSON.stringify(ids));
  if (!list.length) return 0;
  await write(b.db, [st(b.db, `UPDATE locker_files SET level = ?, rule_json = ?, pending = 0, updated_at = ? WHERE id ${LIST}`, to.level, to.rule ? JSON.stringify(to.rule) : null, b.now, JSON.stringify(list.map((x) => x.id))), owner === DEPOT && bump(b.db, "reels")]);
  // 本來私密、現在公開了：訂閱的人還沒聽說過的就通知。
  if (loud(owner, to.level) && list.some((x) => !x.told && !isChatFolder(x.folder_id))) await tellLater(b, owner);
  return list.length;
}
/** NAS 上找不到、自動下架的（depot/nas-gone.ts）：deleted_by 寫這個。不出現在回收桶，30 天後也不清掉，檔案放回來就會回來。 */
export const AWAY = "nas";
/** 收進回收桶：30 天內可以拿回來，之後才真的刪（clean.ts）。回真的收了哪幾個。 */
export async function binFiles(b: Base, owner: string, ids: readonly string[], by: string): Promise<string[]> {
  const list = (await rows<{ id: string }>(b.db, `SELECT id FROM locker_files WHERE owner_id = ? AND id ${LIST} AND deleted_at IS NULL`, owner, JSON.stringify(ids))).map((x) => x.id);
  if (list.length) await write(b.db, [st(b.db, `UPDATE locker_files SET deleted_at = ?, deleted_by = ? WHERE id ${LIST}`, b.now, by, JSON.stringify(list))]);
  return list;
}
export async function unbinFiles(b: Base, owner: string, ids: readonly string[]): Promise<void> {
  await write(b.db, [st(b.db, `UPDATE locker_files SET deleted_at = NULL, deleted_by = NULL WHERE owner_id = ? AND id ${LIST}`, owner, JSON.stringify(ids))]);
}
