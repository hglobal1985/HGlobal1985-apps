/**
 * 設了「誰看得到」的照片和短片：公開的網址不認（pub.ts、clip.ts 先問 shutKeys），只能從這兩支拿，每次都看他的身分（杜杜龍 2026-12-31）。
 * 檔案不用搬：改回「所有人」馬上又打得開，以前分享出去的網址也不會壞。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { gateCenterFile } from "../../shared.ts";
import { canAddPhoto } from "../centers/may.ts";
import { type PhotoRow, photoById } from "./photos.ts";

/** 哪些檔案不可以用公開的網址打開。同一張圖別的地方也公開在用（課程的海報、另一本公開的相簿）就不擋。 */
export const shutKeys = async (b: Base): Promise<ReadonlySet<string>> =>
  new Set(
    await b.snapshot("shut-photos", ["centers"], async () =>
      (
        await rows<{ k: string }>(
          b.db,
          `SELECT k FROM (SELECT file_key AS k, scope, kind FROM photos UNION ALL SELECT video_key, scope, kind FROM photos WHERE video_key IS NOT NULL)
           GROUP BY k HAVING SUM(scope = 'all' OR kind <> 'center') = 0 AND NOT EXISTS (SELECT 1 FROM courses c WHERE c.edm_key = k OR c.cover_key = k OR EXISTS (SELECT 1 FROM json_each(c.posters_json) j WHERE j.value = k))`,
        )
      ).map((r) => r.k),
    ),
  );
/** 這一張給不給他看；不給的說找不到，不說有這張照片。 */
export async function openPhoto(c: Ctx): Promise<PhotoRow> {
  const [r, reach] = await Promise.all([photoById(c, c.params.id ?? ""), c.reach()]);
  return r && r.kind === "center" && gateCenterFile(c.viewer, r.scope, canAddPhoto(reach, r.target_id)).open ? r : notFound("這張照片");
}
