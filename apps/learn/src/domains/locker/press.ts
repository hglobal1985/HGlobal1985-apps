/** 照片存進來：讀拍攝日期、壓小（畫質看不出差別，檔案小很多）、做縮圖。做不了就照原樣存，不擋上傳。 */
import type { Base } from "../../kernel/base.ts";
import type { Env } from "../../kernel/env.ts";
import { extOf, imageSize, realImage } from "../media/image.ts";
import { readable } from "../media/thumbs.ts";
import { exifDate } from "../../shared.ts";

/** 更大的不放進記憶體壓，原樣存。 */
export const PRESS_MAX = 40 * 1024 * 1024;
const THUMB = { width: 480, height: 480, fit: "scale-down", background: "#ffffff" };
export type Pressed = { data: ArrayBuffer; type: string; ext: string; width: number; height: number; takenOn: string | null; thumb: ArrayBuffer | null };

/** 給圖片服務的內容：iPhone 的 HEIC 它自己認得，AVIF 要先幫它解開。 */
async function open(data: ArrayBuffer, type: string, side: number): Promise<ReadableStream | null> {
  const ok = await readable(data, side).catch(() => null);
  return ok?.body ?? (/hei[cf]/.test(type) ? new Response(data).body : null);
}
/** 縮圖（最長邊 480 的 JPEG）；這種圖做不了回 null。連結的預覽圖、影片的畫面也用它。 */
export async function smallPic(env: Env, data: ArrayBuffer, type = ""): Promise<ArrayBuffer | null> {
  const input = env.IMAGES && (await open(data, type, THUMB.width));
  if (!input) return null;
  const out = await (await env.IMAGES!.input(input).transform(THUMB).output({ format: "image/jpeg", quality: 72 })).response().arrayBuffer();
  return out.byteLength ? out : null;
}
export async function pressPhoto(b: Base, data: ArrayBuffer, type: string): Promise<Pressed> {
  const head = new Uint8Array(data, 0, Math.min(32, data.byteLength));
  const real = realImage(head);
  const size = imageSize(new Uint8Array(data)) ?? { width: 0, height: 0 };
  const same = { data, type: real ? `image/${real}` : type || "application/octet-stream", ext: real ? extOf(real) : /hei[cf]/.test(type) ? "heic" : "jpg", ...size, takenOn: exifDate(data) };
  const images = b.env.IMAGES;
  if (!images || !data.byteLength) return { ...same, thumb: null };
  const { format, quality, maxSide } = (await b.settings("locker")).photo;
  const main = async (): Promise<Omit<Pressed, "thumb">> => {
    // 會動的圖壓了就不動了；已經是同一種格式又不大的不用再壓一次。
    if (real === "gif" || (real === format && Math.max(size.width, size.height) <= maxSide)) return same;
    const input = await open(data, type, maxSide);
    if (!input) return same;
    const out = await (await images.input(input).transform({ width: maxSide, height: maxSide, fit: "scale-down", background: "#ffffff" }).output({ format: `image/${format}`, quality })).response().arrayBuffer();
    if (!out.byteLength || (out.byteLength >= data.byteLength && real)) return same;
    return { data: out, type: `image/${format}`, ext: format === "jpeg" ? "jpg" : format, ...(imageSize(new Uint8Array(out)) ?? size), takenOn: same.takenOn };
  };
  const quiet = <T,>(p: Promise<T>, or: T, what: string): Promise<T> => p.catch((e) => (console.error(`${what}失敗，照原樣存：`, e instanceof Error ? e.message : e), or));
  const [m, thumb] = await Promise.all([quiet(main(), same, "壓縮照片"), quiet(smallPic(b.env, data, type), null, "做縮圖")]);
  return { ...m, thumb };
}
