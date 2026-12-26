/** 照片什麼時候拍的、用什麼拍的、檔名：相簿的「照片資訊」會顯示。縮小以後就不見了，要從原檔的開頭讀。 */
import { exifOf } from "@shared/exif.ts";
import type { Picked } from "@kit/ui";

/** 上傳照片時接在網址後面的 info；讀不到日期就只帶檔名。 */
export async function shotInfo(p: Pick<Picked, "file" | "name" | "raw">): Promise<string> {
  const x = exifOf(await (p.raw ?? p.file.slice(0, 512 * 1024)).arrayBuffer().catch(() => new ArrayBuffer(0)));
  return JSON.stringify({ name: p.name.slice(0, 120), ...(x ? { taken: x.taken, make: x.make, model: x.model } : {}) });
}
