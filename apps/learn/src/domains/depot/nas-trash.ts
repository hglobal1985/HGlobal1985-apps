/**
 * 在行動大學刪掉微信影片，NAS 就把影片、封面、資料檔一起放進「垃圾桶」資料夾（杜杜龍 2027-01-02）：
 * 不會真的刪，他自己手動清。從回收桶拿回來，NAS 搬回原本的位置；他在 NAS 自己搬出垃圾桶，這裡也跟著回來。
 * NAS 每一輪來問一次，這裡只說「哪些要在垃圾桶裡」，怎麼搬由 NAS 決定（apps/nas/trash.mjs）。
 */
import { DEPOT } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import { bump } from "../../kernel/versions.ts";
import { AWAY } from "../locker/edit.ts";
import { nasBody, refOf } from "./nas.ts";
import { type NasEdit, nasEdits } from "./nas-edits.ts";
import { pulseStmt } from "../ops/nas-pulse.ts";

const LIST = "(SELECT value FROM json_each(?))";

/**
 * POST /depot/nas/todo { back, now }：back＝他在 NAS 上自己搬出垃圾桶的；now＝NAS 現在的狀況（後台「NAS 影片庫」）。
 * 回現在應該在垃圾桶裡的每一支、在行動大學改過要寫回去的（nas-edits.ts），和後台設定的：幾分鐘一輪、最多登記幾支、同時最多送幾支。
 */
export async function nasTodo(c: Ctx): Promise<{ trash: string[]; edits: NasEdit[]; every: number; most: number; lines: number }> {
  const b = await nasBody<{ back?: unknown; now?: unknown }>(c, 200_000);
  const back = (Array.isArray(b.back) ? b.back : []).filter((x): x is string => typeof x === "string").slice(0, 2000);
  if (back.length) {
    const n = await run(c.db, `UPDATE locker_files SET deleted_at = NULL, deleted_by = NULL WHERE owner_id = ? AND src_ref IN ${LIST} AND deleted_at IS NOT NULL`, DEPOT, JSON.stringify(back.map(refOf)));
    await write(c.db, [st(c.db, `DELETE FROM nas_trash WHERE film_id IN ${LIST}`, JSON.stringify(back)), n > 0 && bump(c.db, "reels")]);
  }
  await write(c.db, [
    pulseStmt(c, b.now),
    st(c.db, `INSERT OR IGNORE INTO nas_trash (film_id, at) SELECT substr(src_ref, 5), ? FROM locker_files WHERE deleted_at IS NOT NULL AND deleted_by IS NOT '${AWAY}' AND owner_id = ? AND src_ref LIKE 'nas:%'`, c.now, DEPOT),
    st(c.db, "DELETE FROM nas_trash WHERE EXISTS (SELECT 1 FROM locker_files f WHERE f.src_ref = 'nas:' || film_id AND f.owner_id = ? AND f.deleted_at IS NULL)", DEPOT),
  ]);
  const [trash, edits, { every, most, lines }] = await Promise.all([rows<{ film_id: string }>(c.db, "SELECT film_id FROM nas_trash"), nasEdits(c), c.settings("nas")]);
  return { trash: trash.map((x) => x.film_id), edits, every, most, lines };
}
/** 回收桶裡的永久刪掉時（locker/clean.ts）：先記下來，NAS 才知道要繼續放在垃圾桶。 */
export const keepTrashed = (b: Base, keys: readonly (string | null)[]): Stmt[] => {
  const ids = keys.flatMap((k) => /^nas\/([\w-]+)\.mp4$/.exec(k ?? "")?.[1] ?? []);
  return ids.length ? [st(b.db, "INSERT OR IGNORE INTO nas_trash (film_id, at) SELECT value, ? FROM json_each(?)", b.now, JSON.stringify(ids))] : [];
};
