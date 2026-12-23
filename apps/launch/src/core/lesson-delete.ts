/** 徹底刪除教材：連同附件、封面、音檔（沒有別人在用才刪檔）。課程編輯刪教材、合併重複影片共用這一份（杜杜龍 2026-12-23 從 routes/admin-lessons.ts 抽出）。 */
import type { D1Database, Env } from "../d1.ts";
import { attachmentKeys, audit, deleteR2Files, renumber } from "../api-core.ts";

/** ids 必須都屬於 courseId 這門課。 */
export async function deleteLessons(env: Env, db: D1Database, ids: string[], courseId: string, by: string): Promise<void> {
  const files: string[] = [];
  const audios: string[] = [];
  for (const one of ids) {
    files.push(...(await attachmentKeys(db, "lesson_id", one)));
    const extras = await db.prepare("SELECT r2_key FROM lesson_extras WHERE lesson_id = ? AND r2_key IS NOT NULL").bind(one).all<{ r2_key: string }>().catch(() => ({ results: [] as { r2_key: string }[] }));
    files.push(...extras.results.map((r) => r.r2_key));
    const lart = await db.prepare("SELECT media_type, media_ref, cover_key, poster_key, photo_key, frame_key FROM lessons WHERE id = ?").bind(one).first<{ media_type: string; media_ref: string | null; cover_key: string | null; poster_key: string | null; photo_key: string | null; frame_key: string | null }>();
    files.push(...[lart?.cover_key, lart?.poster_key, lart?.photo_key, lart?.frame_key].filter((k): k is string => !!k));
    if (lart?.media_type === "audio" && lart.media_ref) audios.push(lart.media_ref);
  }
  await db.batch([
    ...ids.map((one) => db.prepare("DELETE FROM lesson_extras WHERE lesson_id = ?").bind(one)),
    ...ids.map((one) => db.prepare("DELETE FROM lessons WHERE id = ?").bind(one)),
    ...ids.map((one) => audit(db, by, "lesson.delete", "lesson", one)),
  ]);
  await renumber(db, courseId);
  // 完整版影片可能與章節共用同一個音檔：還有別的章節在用就不刪檔。
  for (const ref of new Set(audios)) {
    const shared = await db.prepare("SELECT 1 AS ok FROM lessons WHERE media_ref = ? LIMIT 1").bind(ref).first();
    if (!shared) await env.MEDIA?.delete(ref).catch(() => undefined);
  }
  await deleteR2Files(env, files); // 附件檔案與封面徹底從儲存空間刪除
}
