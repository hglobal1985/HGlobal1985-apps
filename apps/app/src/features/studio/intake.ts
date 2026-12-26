/** 收進來：貼上的網址、選的檔案、照片、錄音 → 自動帶好標題、長度、日期、分享人的教材。 */
import { api } from "@kit/data";
import type { Picked } from "@kit/ui";
import { kindOfFile, nameWithoutExt } from "@shared/links.ts";
import type { DepotFile } from "@shared/depot.ts";
import { SITES } from "@shared/sites.ts";
import type { Probe } from "@shared/studio-api.ts";
import { blankLesson, type FileDoc, type LessonDoc, LIMITS, studioId } from "@shared/studio.ts";
import { sendFile, type Uploaded } from "../files/send.ts";
import { soundSeconds } from "./sound";

export const readLink = (url: string): Promise<Probe> => api<Probe>("POST", "/studio/probe", { url });
export const fileDoc = (up: Uploaded, main: boolean): FileDoc => ({ id: studioId("f"), main, name: up.name, kind: "file", type: up.kind, key: up.key, hash: up.hash, url: null, size: up.size, mime: up.mime });
export type SendOptions = { onProgress?: (ratio: number) => void; signal?: AbortSignal };
/** 檔案先傳上去；聲音檔會變成可以在課程裡播的聲音，其他的當作檔案教材。 */
export async function readFile(p: Picked, how: SendOptions = {}): Promise<Probe> {
  const sound = kindOfFile(p.name, p.type).kind === "audio";
  const [up, seconds] = await Promise.all([sendFile(p, how), sound ? soundSeconds(p.uri) : 0]);
  if (sound) return api<Probe>("POST", "/studio/probe", { audio: { key: up.key, seconds, name: p.name } });
  return { media: null, file: fileDoc(up, true), list: null, title: nameWithoutExt(p.name), on: null, minutes: 0, people: [], same: [] };
}
/** 附件：不收影片和聲音（那些要自己當一筆教材）。回說不行的原因。 */
export const badExtra = (name: string, type: string): string | null => (["audio", "video"].includes(kindOfFile(name, type).kind) ? "影片和聲音請另外新增一筆教材，不能當附件" : null);

/** 檔案庫裡的一個檔案 → 一個連結（課程裡的檔案連到那一堂）。誰打得開照檔案自己的規定。 */
export const depotDoc = (f: DepotFile, main: boolean): FileDoc => ({
  id: studioId("f"), main, name: f.name, kind: "link", type: f.kind, key: null, hash: null, url: f.link ?? SITES.learn + (f.lesson?.path ?? `/f/${f.id}`), size: 0, mime: "",
});
export const depotProbe = (f: DepotFile): Probe => ({ media: null, file: depotDoc(f, true), list: null, title: nameWithoutExt(f.name), on: null, minutes: 0, people: [], same: [] });

/** 認出來的東西 → 一筆教材。 */
export const lessonOf = (f: Probe): LessonDoc => blankLesson(studioId("l"), { title: f.title.trim().slice(0, LIMITS.title), media: f.media?.id ?? null, minutes: f.minutes, on: f.on, people: f.people, files: f.file ? [f.file] : [] });
/** 換掉這一筆的影片或檔案：標題、日期、分享人自己填過的留著，起訖和封面秒數從頭來。 */
export function swapInto(l: LessonDoc, f: Probe): Partial<LessonDoc> {
  return {
    media: f.media?.id ?? null, start: null, end: null, thumbSec: null, minutes: f.minutes, files: [...(f.file ? [f.file] : []), ...l.files.filter((x) => !x.main)],
    ...(l.title.trim() ? {} : { title: f.title.slice(0, LIMITS.title) }), ...(l.on ? {} : { on: f.on }), ...(l.people.length ? {} : { people: f.people }),
  };
}
