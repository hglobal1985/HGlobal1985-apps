/** 看過、下載過幾次：「最多人看」和後台統計用。課程裡的檔案在課程頁打開也算。 */
import type { D1Database } from "../../shared.ts";
import { st, write } from "../../kernel/db.ts";

export const countUp = (db: D1Database, id: string, what: "views" | "downloads"): Promise<unknown> =>
  write(db, [st(db, `INSERT INTO depot_files (file_id, ${what}) VALUES (?, 1) ON CONFLICT(file_id) DO UPDATE SET ${what} = ${what} + 1`, id)]);
