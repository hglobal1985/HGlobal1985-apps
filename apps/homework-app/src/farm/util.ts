/** 交誼廳／農場共用的小工具（2026-12-04 架構健康檢查：原本 6 個檔案各自複製一份）。新檔案請從這裡 import，不要再複製。 */

/** 深紫墨線色（框線、描邊、字）。 */
export const INK = "#4a3a5a";

/** 把 v 限制在 a～b 之間。 */
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** 永遠回傳 0～m-1 的餘數（負數也一樣）。 */
export const mod = (n: number, m: number): number => ((n % m) + m) % m;
