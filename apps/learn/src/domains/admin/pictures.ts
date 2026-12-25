/**
 * 後台「圖片畫質」：課程用的圖和短影片（和寰宇繳作業共用同一份，放在 KV），加上雲端檔案的照片（後台設定 locker.photo）。
 * 這裡只管「之後傳上來的」；已經存好的不會變。
 */
import { DEFAULT_SHARED_UPLOAD, normalizeSharedUpload, readSharedUpload, resetSharedUploadMemo, writeSharedUpload } from "../../../../../packages/server-shared/src/upload-settings.ts";
import { type CloudPhoto, type PictureRules, type PicturesPage, picturesText, type UploadRules } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { write } from "../../kernel/db.ts";
import { fail, sha256 } from "../../kernel/http.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

const verOf = async (v: PictureRules): Promise<string> => (await sha256(JSON.stringify(v))).slice(0, 16);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
async function now(c: Ctx): Promise<PictureRules> {
  resetSharedUploadMemo(); // 設定頁一定要看到最新的，不用記憶體裡那一份
  const [course, cloud] = await Promise.all([readSharedUpload(c.env.SHARED), loadSetting(c, "locker")]);
  return { course: course ?? DEFAULT_SHARED_UPLOAD, cloud: cloud.value.photo };
}
async function putCourse(c: Ctx, v: UploadRules): Promise<void> {
  await writeSharedUpload(c.env.SHARED, v);
  c.mem.keep("upload-rules", v, 60_000); // media/store.ts 記一分鐘的那一份也換掉
}
/** GET /admin/pictures */
export async function picturesPage(c: Ctx): Promise<PicturesPage> {
  const value = await now(c);
  return { value, ver: await verOf(value) };
}
/** PUT /admin/pictures {value, ver} */
export async function savePictures(c: Ctx): Promise<PicturesPage & { undo: UndoInfo }> {
  const b = await c.body<{ value?: { course?: Record<string, unknown>; cloud?: Partial<CloudPhoto> }; ver?: string }>();
  const old = await now(c);
  if (b.ver !== (await verOf(old))) return fail(409, "changed", "有人剛剛改過這一頁（也可能是在寰宇繳作業改的），請重新整理後再改一次");
  const course = normalizeSharedUpload(b.value?.course ?? {}, old.course);
  const want = { ...old.cloud, ...b.value?.cloud };
  const text = picturesText(old, { course, cloud: want }) || "圖片畫質";
  const back = undoable(c, "admin.pictures", "已改圖片畫質", old);
  const cloud = same(want, old.cloud) ? old.cloud : (await saveSetting(c, "locker", { photo: want }, undefined, "已改圖片畫質", text)).value.photo;
  const moved = !same(course, old.course);
  if (moved) await putCourse(c, course);
  await write(c.db, [moved ? audit(c, "pictures", "setting", "pictures", text) : null, back.stmt]);
  return { value: { course, cloud }, ver: await verOf({ course, cloud }), undo: back.undo };
}
export async function undoPictures(c: Ctx, d: PictureRules): Promise<void> {
  await putCourse(c, d.course);
  if (!same((await loadSetting(c, "locker")).value.photo, d.cloud)) await saveSetting(c, "locker", { photo: d.cloud }, undefined, "復原圖片畫質");
}
