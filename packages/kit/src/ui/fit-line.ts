/** 固定寬度的格子裡放一行短字：放不下就縮小一點，不要出現「…」（杜杜龍：先縮小、再換行）。純計算，測試看 tests/ui-core.test.ts。 */

/** 這一行字大約有幾個字寬：中文一個字算 1，英文、數字算 0.58。 */
export const lineWidth = (text: string): number => [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 0xff ? 1 : 0.58), 0);
/** 放得進 room 的字級：最大 size、最小 min（連最小都放不下就讓它換行）。room 還沒量到時照原本的大小。 */
export function fitLine(text: string, room: number | null, size: number, min: number): number {
  if (!room) return size;
  return Math.max(min, Math.min(size, Math.floor((room / lineWidth(text)) * 2) / 2));
}
