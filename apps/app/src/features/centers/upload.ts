/** 中心頁右下角的＋：上傳活動海報或中心的照片，一次可以選很多張。 */
import { errorText, refresh, RequestError, upload } from "@kit/data";
import { choiceSheet, flashText, pickImages, undoBar, type UndoInfo } from "@kit/ui";

export async function addPhotos(url: string, use: "edm" | "cover"): Promise<void> {
  const list = await pickImages({ many: true, max: 2400 });
  if (!list.length) return;
  let done = 0;
  let last: UndoInfo | null = null;
  for (const p of list) {
    if (list.length > 1) flashText(`上傳中 ${done + 1}/${list.length}`, "plain");
    try {
      last = (await upload<{ undo: UndoInfo }>(`${url}/photos/${use}`, p.file)).undo;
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
/** 中心相簿的＋：照片，或一支短片。 */
export async function addShots(url: string): Promise<void> {
  const kind = await choiceSheet({ title: "要放什麼", options: [{ key: "photo", label: "照片", sub: "一次可以選很多張" }, { key: "clip", label: "短片", sub: "最長 60 秒，手機會先壓小再傳" }] });
  if (kind === "photo") return addPhotos(url, "cover");
  if (kind !== "clip") return;
  try {
    const { sendClip } = await import("@/features/albums/clip-up.ts");
    if (!(await sendClip(`${url}/photos/cover`, (t) => flashText(t, "plain")))) return;
    void refresh(url);
    flashText("短片放上去了");
  } catch (e) {
    flashText(!(e instanceof RequestError) && e instanceof Error ? e.message : errorText(e), "bad");
  }
}
