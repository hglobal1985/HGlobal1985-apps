/** 剪圖框的算法（純函式，測試看 tests/ui-core.test.ts）。x、y、w 都是 0～1；高度由「剪出來的寬÷高」算出來。 */
import type { CropBox } from "./files.ts";

export type CropArea = { /** 原圖的寬高。 */ width: number; height: number; /** 剪出來的寬 ÷ 高。 */ ratio: number };
/** 框最小是整張寬度的兩成，再小就糊了。 */
const MIN = 0.2;
/** 框的高度佔整張的幾成。 */
export const boxTall = (a: CropArea, w: number): number => (w * a.width) / a.ratio / a.height;
/** 框最寬可以到哪裡：很扁的圖受高度限制。 */
export const maxWide = (a: CropArea): number => Math.min(1, (a.height * a.ratio) / a.width);
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** 收進圖的範圍裡。 */
export function fitBox(a: CropArea, b: CropBox): CropBox {
  const w = clamp(b.w, Math.min(MIN, maxWide(a)), maxWide(a));
  return { x: clamp(b.x, 0, 1 - w), y: clamp(b.y, 0, 1 - boxTall(a, w)), w };
}
/** 一開始的框：最寬、靠上（海報的標題通常在最上面）；橫的照片放正中間。 */
export function firstBox(a: CropArea): CropBox {
  const w = maxWide(a);
  return fitBox(a, { x: (1 - w) / 2, y: a.width >= a.height ? (1 - boxTall(a, w)) / 2 : 0, w });
}
/** 從正中間放大、縮小（滑桿用）。 */
export function zoomBox(a: CropArea, b: CropBox, w: number): CropBox {
  const now = fitBox(a, { ...b, w });
  return fitBox(a, { x: b.x + (b.w - now.w) / 2, y: b.y + (boxTall(a, b.w) - boxTall(a, now.w)) / 2, w: now.w });
}
/** 拉一個角：對面那個角不動。right、low＝拉的是右邊、下面的角；by＝寬度變多少。 */
export function pullCorner(a: CropArea, b: CropBox, right: boolean, low: boolean, by: number): CropBox {
  const tall = boxTall(a, b.w);
  const room = Math.min(right ? 1 - b.x : b.x + b.w, ((low ? 1 - b.y : b.y + tall) * a.height * a.ratio) / a.width);
  const w = clamp(b.w + by, Math.min(MIN, maxWide(a)), room);
  return fitBox(a, { x: right ? b.x : b.x + b.w - w, y: low ? b.y : b.y + tall - boxTall(a, w), w });
}
