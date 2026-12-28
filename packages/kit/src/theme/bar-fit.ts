/**
 * 上方工具列的標題多大（純計算，測試看 tests/mute.test.ts）。
 * 工具列的高度每一頁都一樣、永遠不變（杜杜龍 2026-12-28）：字放不下就自己縮小，再放不下才排成兩行、三行，不用「…」，也不會把工具列撐高。
 * App 的 TopBar 和伺服器先畫的外框（apps/app/stage/run/head.ts）用同一支，換手時才不會跳。
 */
/** 都是螢幕上真正的點數，不再乘放大倍數。 */
export type BarFit = { size: number; line: number; sub: number; subLine: number; subRows: number };
/** 幾個全形字寬；英文和數字算半個多一點。 */
export const wideOf = (text: string): number => [...text].reduce((n, x) => n + (x.charCodeAt(0) < 0x2e80 ? 0.56 : 1), 0);

const half = (n: number): number => Math.floor(n * 2) / 2;
/** 比原本小到這個比例還放不下一行，才排成兩行。 */
const SHRINK = 0.7;

/** room＝標題分到多寬；high＝工具列多高；text＝字現在放大幾倍。 */
export function barFit(title: string, sub: string, room: number, high: number, text: number): BarFit {
  // 留一點點，字型寬窄不一樣時才不會多換一行。
  const w = Math.max(room, 30) * 0.97;
  const h = high - 6;
  // 第二行也一樣：縮到 9 還放不下一行，就排成兩行。
  const long = wideOf(sub);
  const flat = Math.min(13 * text, h * 0.3, w / Math.max(1, long));
  const subRows = sub ? (flat < 9 ? 2 : 1) : 0;
  const small = !sub ? 0 : half(subRows === 1 ? flat : Math.max(7.5, Math.min(13 * text, h * 0.21, w / Math.ceil(long / 2 + 0.5))));
  const subLine = Math.ceil(small * (subRows === 2 ? 1.2 : 1.35));
  const subHigh = subLine * subRows;
  const wide = Math.max(1, wideOf(title));
  const base = 19 * text;
  const one = Math.min(base, w / wide, (h - subHigh) / 1.25);
  let size = one;
  // 排成幾行：每一行放得下整數個字，加起來要裝得下整個標題。
  if (one < Math.min(base, (h - subHigh) / 1.25) * SHRINK)
    for (const n of [2, 3]) {
      const each = Math.ceil(wide / n + 0.5);
      size = Math.max(size, Math.min(base, w / each, (h - subHigh) / (n * 1.18)));
    }
  size = half(size);
  return { size, line: Math.floor(size * (size === half(one) ? 1.25 : 1.18)), sub: small, subLine, subRows };
}
