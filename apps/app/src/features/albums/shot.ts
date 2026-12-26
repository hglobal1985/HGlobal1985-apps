/** 照片什麼時候拍的、用什麼拍的、檔名：相簿的「照片資訊」會顯示。選好的照片已經縮小過，要從原檔的開頭讀。 */
import { exifOf } from "@shared/exif.ts";
import type { Picked } from "@kit/ui";

/** 上傳照片時接在網址後面的 info；讀不到日期就只帶檔名。 */
export async function shotInfo(p: Picked): Promise<string> {
  const x = p.raw ? exifOf(await p.raw.arrayBuffer().catch(() => new ArrayBuffer(0))) : null;
  return JSON.stringify({ name: p.name.slice(0, 120), ...(x ? { taken: x.taken, make: x.make, model: x.model } : {}) });
}
