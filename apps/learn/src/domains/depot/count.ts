/** 檔案庫的數字：看過、下載過幾次；一共有幾個檔案。 */
import { DEPOT, type D1Database } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, st, write } from "../../kernel/db.ts";
import { courseFiles } from "./items.ts";

/** 「最多人看」和後台統計用；課程裡的檔案在課程頁打開也算。 */
export const countUp = (db: D1Database, id: string, what: "views" | "downloads"): Promise<unknown> =>
  write(db, [st(db, `INSERT INTO depot_files (file_id, ${what}) VALUES (?, 1) ON CONFLICT(file_id) DO UPDATE SET ${what} = ${what} + 1`, id)]);

/** 找課頁標題列上的數字：每個人看到的一樣。直接放進來的幾個記五分鐘。 */
export async function filesTotal(c: Ctx): Promise<number> {
  let own = c.mem.note<number>("depot.own");
  if (own === undefined) {
    own = (await row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL AND level <> 'private'", DEPOT))?.n ?? 0;
    c.mem.keep("depot.own", own, 300_000);
  }
  return courseFiles(await c.catalog()).length + own;
}
