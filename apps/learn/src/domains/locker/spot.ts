/** 給按讚、留言、點閱、清單用：這些檔案還在不在、是誰的、這個人看不看得到。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows } from "../../kernel/db.ts";
import { busy } from "../../kernel/http.ts";
import { DEPOT } from "../../shared.ts";
import { type Lock, eyesOf } from "./see.ts";

export type FileSpot = { id: string; name: string; owner: string; open: boolean };
/** 拿著網址來的就算：「有連結的人」也可以留言、按讚。會員中心沒回答時請他等一下，不可以說他沒有權限。 */
export async function fileSpot(c: Ctx, id: string): Promise<FileSpot | null> {
  const r = await row<Lock & { id: string; name: string }>(c.db, "SELECT id, name, owner_id, level, rule_json FROM locker_files WHERE id = ? AND deleted_at IS NULL", id);
  if (!r) return null;
  const eyes = await eyesOf(c, [r]);
  const open = eyes.can(r, true);
  return !open && eyes.unsure ? busy() : { id: r.id, name: r.name, owner: r.owner_id === DEPOT ? "" : r.owner_id, open };
}
/** 檔案 → 主人（課程檔案下載的沒有主人，不用通知誰）。 */
export async function fileOwners(c: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  return new Map((await rows<{ id: string; owner_id: string }>(c.db, "SELECT id, owner_id FROM locker_files WHERE id IN (SELECT value FROM json_each(?)) AND owner_id <> 'depot'", JSON.stringify([...new Set(ids)]))).map((r) => [r.id, r.owner_id]));
}
