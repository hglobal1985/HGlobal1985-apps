/** 固定寬度的格子裡放一行短字：放不下就縮小一點，不要出現「…」（杜杜龍：先縮小、再換行）。純計算，測試看 tests/ui-core.test.ts。 */

import { wordsOf } from "./words.ts";

/** 這一行字大約有幾個字寬：中文一個字算 1（連接點「・」畫出來是半形，算一半），大寫英文算 0.76，小寫英文、數字算 0.58。 */
export const lineWidth = (text: string): number => [...text].reduce((n, ch) => n + (ch === "・" || ch === "･" ? 0.5 : ch.charCodeAt(0) > 0xff ? 1 : ch >= "A" && ch <= "Z" ? 0.76 : 0.58), 0);
/** 放得進 room 的字級：最大 size、最小 min（連最小都放不下就讓它換行）。room 還沒量到時照原本的大小。 */
export function fitLine(text: string, room: number | null, size: number, min: number): number {
  if (!room) return size;
  return Math.max(min, Math.min(size, Math.floor((room / lineWidth(text)) * 2) / 2));
}
/** 每一個詞都整個放得進一行：這時候只在詞和詞中間換行（「成功之夜／2026」，不要變成「成功之／夜 2026」）。 */
export const keepsWords = (text: string, w: number, size: number): boolean => wordsOf(text).every((x) => lineWidth(x) * size <= w * 0.97);
/** 這個字級、這個寬度會排成幾行：空白、詞和詞中間可以斷，一個詞太長再照寬度斷；標點不能放在行頭，所以多留半個字。 */
const rowsAt = (text: string, w: number, size: number): number => {
  const per = Math.max(1, w / size - (/[（）()《》「」：:，。！？!?、]/.test(text) ? 0.9 : 0.2));
  let [rows, at] = [1, 0];
  for (const part of text.split(/\s+/).filter(Boolean)) for (const [i, word] of wordsOf(part).entries()) {
    const wide = lineWidth(word);
    const gap = at && !i ? 0.3 : 0;
    if (at && at + gap + wide > per) [rows, at] = [rows + 1, 0];
    const more = Math.ceil(wide / Math.floor(per || 1)) - 1;
    rows += more;
    at = more ? wide % Math.floor(per) : at + (at ? gap : 0) + wide;
  }
  return rows;
};
/** 一段字放進 w×h 的框、可以換行，最大能用多大的字。一行至少放得下三個字，不然會變成直的一條。 */
export function fitBlock(text: string, w: number, h: number, max: number, min: number, lead = 1.25): number {
  for (let size = max; size > min; size -= 1) if (w / size >= Math.min(3, lineWidth(text)) && rowsAt(text, w, size) * size * lead <= h) return size;
  return min;
}
