import { COVER_ASPECT } from "@/ui/stage-frame";
import type { Rect } from "@/features/admin/image-tools";

export { COVER_ASPECT };
/** 預覽圖、目前封面縮圖用的 CSS 比例字串。 */
export const COVER_ASPECT_CSS = `${COVER_ASPECT} / 1`;

/**
 * 預設的封面裁切框（杜杜龍 2026-12-11：比例＝手機上看到的封面 COVER_ASPECT）：盡量大、水平置中、垂直置中。
 * 課程 EDM（edm-manager）與中心／系列（art-uploader）共用，不可各寫一份。
 */
export function defaultCover(img: HTMLImageElement): Rect {
  const w = Math.min(img.naturalWidth, img.naturalHeight * COVER_ASPECT);
  const h = w / COVER_ASPECT;
  // 垂直置中：一般照片與海報的主角多半在中間（杜杜龍 2026-11-15）。
  return { x: Math.round((img.naturalWidth - w) / 2), y: Math.max(0, Math.round((img.naturalHeight - h) / 2)), w: Math.round(w), h: Math.round(h) };
}

/** 以存起來的封面框（占圖片寬高的比例）還原成像素；高度依目前的封面比例重算。 */
export function rectFrom(img: HTMLImageElement, r: { x: number; y: number; w: number }): Rect {
  const w = Math.round(r.w * img.naturalWidth);
  const h = Math.min(img.naturalHeight, Math.round(w / COVER_ASPECT));
  return { x: Math.round(r.x * img.naturalWidth), y: Math.min(Math.round(r.y * img.naturalHeight), Math.max(0, img.naturalHeight - h)), w, h };
}
