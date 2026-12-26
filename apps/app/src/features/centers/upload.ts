/** 中心頁右下角的＋：上傳活動海報或中心的照片，一次可以選很多張。 */
import { errorText, refresh, upload, withQuery } from "@kit/data";
import { flashText, pickImages, undoBar, type UndoInfo } from "@kit/ui";
import { shotInfo } from "../albums/shot.ts";

export async function addPhotos(url: string, use: "edm" | "cover"): Promise<void> {
  const list = await pickImages({ many: true, max: 2400 });
  if (!list.length) return;
  let done = 0;
  let last: UndoInfo | null = null;
  for (const p of list) {
    if (list.length > 1) flashText(`上傳中 ${done + 1}/${list.length}`, "plain");
    try {
      last = (await upload<{ undo: UndoInfo }>(withQuery(`${url}/photos/${use}`, { info: await shotInfo(p) }), p.file)).undo;
      done++;
    } catch (e) {
      flashText(errorText(e), "bad");
      break;
    } finally {
      p.forget();
    }
  }
  if (!done) return;
  void refresh(url);
  if (done === 1 && last) undoBar(last, () => refresh(url));
  else flashText(`已上傳 ${done} 張`);
}
