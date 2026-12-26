/**
 * 把圖存到手機或電腦（網頁版）。手機跳出分享選單，裡面有「儲存影像」；電腦直接下載。
 * 一定是原圖的大小（杜杜龍 2026-11-25）；手機相簿和 LINE 讀不懂 AVIF、WebP，在這裡換成 JPG。
 */
import { apiUrl } from "../data/client.ts";
import { flashText } from "./flash.ts";
import { handOver, safeName } from "./save-file.web.ts";

/** 太大的圖有些手機會偷偷縮小，直接給原本的檔案。 */
const MOST = 64_000_000;
async function asJpg(blob: Blob): Promise<Blob> {
  if (!/avif|webp/.test(blob.type)) return blob;
  try {
    const pic = await createImageBitmap(blob);
    if (pic.width * pic.height > MOST) return blob;
    const canvas = Object.assign(document.createElement("canvas"), { width: pic.width, height: pic.height });
    canvas.getContext("2d")!.drawImage(pic, 0, 0);
    pic.close();
    return await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b ?? blob), "image/jpeg", 0.95));
  } catch {
    return blob;
  }
}
const EXT: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
async function grab(url: string, name: string): Promise<File> {
  const r = await fetch(apiUrl(url));
  const got = await r.blob();
  if (!r.ok || !/^(image|video)\//.test(got.type)) throw new Error("拿不到");
  const blob = await asJpg(got);
  return new File([blob], `${safeName(name, "照片")}.${EXT[blob.type] ?? "jpg"}`, { type: blob.type });
}
/** 一次存很多張：抓到幾張存幾張，有拿不到的會說。 */
export async function saveImages(list: readonly { url: string; name: string }[]): Promise<boolean> {
  const got: File[] = [];
  // 一次抓四張：太多張同時抓，手機的記憶體會不夠。
  for (let i = 0; i < list.length; i += 4) got.push(...(await Promise.all(list.slice(i, i + 4).map((x) => grab(x.url, x.name).catch(() => null)))).filter((x) => x !== null));
  if (!got.length) return flashText(list.length > 1 ? "這些照片現在拿不到，請再試一次" : "這張圖現在拿不到，請再試一次", "bad"), false;
  if (got.length < list.length) flashText(`有 ${list.length - got.length} 張拿不到，先存其他的`, "bad");
  return handOver(got);
}
export const saveImage = (url: string, name: string): Promise<boolean> => saveImages([{ url, name }]);
