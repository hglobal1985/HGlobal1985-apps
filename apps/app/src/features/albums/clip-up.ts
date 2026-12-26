/**
 * 短片上傳（課程區塊、中心相簿）：在手機裡先剪成 60 秒以內、壓小，再傳。
 * 先傳它的封面（和照片一樣存），再把影片掛上去；影片傳失敗就把那張封面收掉，不會多一張不會動的照片。
 *   await sendClip("/blocks/編號/photos", (說到哪) => …)
 */
import { api, upload } from "@kit/data";
import { pickFiles } from "@kit/ui";
import type { Photo } from "@shared/walk/center.ts";
import { openTape } from "@/features/admin/openers/cutter";

const LONGEST = 60;
export async function sendClip(url: string, say: (text: string) => void): Promise<Photo | null> {
  const [p] = await pickFiles({ accept: "video/*" });
  if (!p) return null;
  say("準備中");
  const tape = await openTape(p.file).catch((e: unknown) => (p.forget(), Promise.reject(e as Error)));
  try {
    const clip = await tape.cut(0, Math.min(LONGEST, tape.long), { onProgress: (r) => say(`壓縮中 ${Math.round(r * 100)}%`) });
    say("上傳中");
    const { photo } = await upload<{ photo: Photo }>(url, clip.cover);
    try {
      return (await upload<{ photo: Photo }>(`/photos/${photo.id}/video?seconds=${Math.round(clip.seconds)}`, clip.file, { method: "PUT", onProgress: (r) => say(`上傳中 ${Math.round(r * 100)}%`) })).photo;
    } catch (e) {
      await api("DELETE", `${url.replace(/\/(edm|cover)$/, "")}/${photo.id}`).catch(() => undefined);
      throw e;
    }
  } finally {
    tape.close();
    p.forget();
  }
}
