/** 打開教材的檔案：連結直接去、影片和聲音交給全站唯一的播放器、圖片和文件在 App 裡面看。 */
import type { LessonFile } from "@shared/content.ts";
import { SITES } from "@shared/sites.ts";
import type { CoursePage, PageLesson } from "@shared/watch/course.ts";
import { api } from "@kit/data";
import { go, openOutside } from "@kit/layers";
import { flashText } from "@kit/ui";
import { type FileUrl, viewFile } from "@/features/files/view.ts";
import { mayLook, maySave } from "@/features/files/save-gate.tsx";
import { player } from "../player/store.ts";
import { denied } from "./denied.ts";

/** play＝在畫面裡看或播（三小時內有效）；不給＝下載原始檔（一次）。 */
export const askFile = (id: string, play: boolean): Promise<FileUrl> => api<FileUrl>("POST", `/materials/${encodeURIComponent(id)}/open`, play ? { play } : {});
export const isMedia = (f: Pick<LessonFile, "type">): boolean => f.type === "audio" || f.type === "video";

export async function openFile(page: CoursePage, l: PageLesson, f: LessonFile): Promise<void> {
  if (!l.gate.open) return denied(page, l.gate);
  if (f.look && !(await mayLook(f.look))) return;
  try {
    if (f.kind === "link") return !f.url ? flashText("這個連結沒有網址", "bad") : f.url.startsWith(`${SITES.learn}/`) ? go(f.url.slice(SITES.learn.length)) : openOutside(f.url);
    if (!isMedia(f)) return viewFile({ id: f.id, name: f.name, type: f.type, size: f.size, ask: () => askFile(f.id, true), save: () => askFile(f.id, false), gate: f.save });
    const got = await askFile(f.id, true);
    player.openFile({ key: `file:${f.id}`, title: f.name, sub: l.title, href: page.card.path, place: page.card.id, url: got.url, sound: f.type === "audio", pic: l.pic });
  } catch (e) {
    denied(page, e);
  }
}
/** 下載原始檔：先在這一下按的時候開好位置，手機才不會擋。 */
export async function saveFile(page: CoursePage, l: PageLesson, f: LessonFile): Promise<void> {
  if (!l.gate.open) return denied(page, l.gate);
  if (!(await maySave(f.save, f.look ? undefined : () => void openFile(page, l, f)))) return;
  await saveBy(page, () => askFile(f.id, false));
}
/** 放在附件的聲音檔、影片檔：下載原始檔。 */
export async function saveOwn(page: CoursePage, l: PageLesson): Promise<void> {
  if (!l.gate.open) return denied(page, l.gate);
  if (await maySave(l.own?.gate)) await saveBy(page, () => api<FileUrl>("POST", `/lessons/${encodeURIComponent(l.id)}/save`, {}));
}
async function saveBy(page: CoursePage, ask: () => Promise<FileUrl>): Promise<void> {
  try {
    const { saveUrl } = await import("@/features/files/save");
    await saveUrl(await ask());
  } catch (e) {
    denied(page, e);
  }
}
/** 放在附件的 YouTube、乾淨世界影片：打開它原本的網站。 */
export async function openOwn(l: PageLesson): Promise<void> {
  if ((await maySave(l.own?.gate)) && l.own?.url) openOutside(l.own.url);
}
