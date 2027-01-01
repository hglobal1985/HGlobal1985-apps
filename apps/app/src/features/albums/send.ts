/**
 * 傳照片和短片：一次選很多個，一個一個壓小、上傳；面板關掉、換到別頁都會繼續傳。
 *   const now = useSending(url);            // 傳到第幾個
 *   void sendShots({ to: url, clip, drop, fresh });
 */
import { api, errorText, upload, withQuery } from "@kit/data";
import { warnUnload } from "@kit/layers";
import { createStore } from "@kit/store";
import { flashText, pickFiles, type Picked, shrinkImage, undoBar, type UndoInfo } from "@kit/ui";
import { rawExif, withExif } from "@shared/exif.ts";
import { type ClipMax, clipOf } from "./clip";
import { shotInfo } from "./shot";

export type Sending = { /** 正在傳第幾個（從 1 開始）。 */ at: number; all: number; /** 這一個做到哪裡（0～1）。 */ part: number; clip: boolean };
type Way = {
  /** POST 照片的網址。 */
  to: string;
  /** 可以放短片：最長幾秒、最大多少；不給就只收照片。 */
  clip?: ClipMax;
  /** 短片傳到一半失敗：把那張封面拿掉的網址。 */
  drop: (id: string) => string;
  fresh: () => unknown;
};
type Got = { photo: { id: string }; undo: UndoInfo; /** 短片太長，只放了前面那一段。 */ short?: boolean };
const now = createStore<Readonly<Record<string, Sending>>>({});
export const useSending = (to: string): Sending | undefined => now.use((v) => v[to]);
const say = (to: string, s: Sending | null) =>
  now.set((old) => {
    const { [to]: _, ...rest } = old;
    return s ? { ...rest, [to]: s } : rest;
  });

/** 縮小以後 EXIF 會不見：先把原檔整段抄出來，縮好再原封不動接回去（拍攝時間、相機、地點…，杜杜龍 2027-01-01：下載的也要有）。 */
async function small(p: Picked): Promise<Blob> {
  const { file } = await shrinkImage(p.file, { max: 2400 });
  if (file === p.file || file.type !== "image/jpeg") return file;
  const exif = rawExif(await p.file.arrayBuffer().catch(() => new ArrayBuffer(0)));
  return exif ? new Blob([withExif(await file.arrayBuffer(), exif, true)], { type: "image/jpeg" }) : file;
}
async function one(p: Picked, w: Way, tick: (part: number, clip: boolean) => void): Promise<Got> {
  if (!p.type.startsWith("video/")) return upload<Got>(withQuery(w.to, { info: await shotInfo(p) }), await small(p), { onProgress: (r) => tick(r, false) });
  if (!w.clip) throw new Error("這裡只能放照片");
  // 壓影片佔大半，剩下的是上傳。
  const c = await clipOf(p.file, w.clip, (r) => tick(r * 0.8, true));
  const got = await upload<Got>(w.to, c.still);
  try {
    await upload(`/photos/${got.photo.id}/video?seconds=${c.seconds}`, c.file, { method: "PUT", headers: { "content-type": c.file.type }, onProgress: (r) => tick(0.8 + r * 0.2, true) });
  } catch (e) {
    await api("DELETE", w.drop(got.photo.id)).catch(() => undefined);
    throw e;
  }
  return { ...got, short: c.short };
}
export async function sendShots(w: Way): Promise<void> {
  if (now.get()[w.to]) return flashText("上一批還在傳，傳完再加");
  const list = await pickFiles({ many: true, accept: w.clip ? "image/*,video/*" : "image/*" });
  if (!list.length) return;
  let ok = 0;
  let last: UndoInfo | null = null;
  let short = 0;
  const bad: string[] = [];
  warnUnload(true);
  for (const [i, p] of list.entries()) {
    // 進度每走百分之二才重畫一次。
    let was = -1;
    const tick = (part: number, clip: boolean) => {
      const step = Math.floor(part * 50);
      if (step === was) return;
      was = step;
      say(w.to, { at: i + 1, all: list.length, part, clip });
    };
    tick(0, p.type.startsWith("video/"));
    try {
      const got = await one(p, w, tick);
      last = got.undo;
      if (got.short) short++;
      ok++;
      await w.fresh();
    } catch (e) {
      bad.push(errorText(e));
    } finally {
      p.forget();
    }
  }
  say(w.to, null);
  warnUnload(false);
  if (bad.length) flashText(`${ok ? `已上傳 ${ok} 個，` : ""}有 ${bad.length} 個沒有傳上去：${bad[0]}`, "bad");
  else if (short) flashText(`已上傳 ${ok} 個；影片太長的只放前 ${w.clip!.sec} 秒`, "good");
  else if (ok === 1 && last) undoBar(last, w.fresh);
  else flashText(`已上傳 ${ok} 個`, "good");
}
