/**
 * 上方工具列的標題放在哪裡、多大（純計算，測試看 tests/bar-fit.test.ts）。
 * 右邊的按鈕永遠留在最上面那一列、靜音鈕永遠在最右邊；字放很大、按鈕又多，標題會被擠成一個字一行時，標題自己排到下面一行。
 * App 的 TopBar 和伺服器先畫的外框（apps/app/stage/run/head.ts）用同一支，換手時才不會跳。
 */
export type BarFit = {
  /** 標題自己排一行，放在按鈕下面。 */
  below: boolean;
  size: number;
  line: number;
  /** 字級不再乘放大倍數（兩三個字的標題，原本的大小放不下時固定 22）。 */
  fixed: boolean;
};
/** 幾個全形字寬；英文和數字算半個多一點。 */
export const wideOf = (text: string): number => [...text].reduce((n, x) => n + (x.charCodeAt(0) < 0x2e80 ? 0.56 : 1), 0);

/** room＝標題和按鈕排同一列時，標題分到多寬；text＝字現在放大幾倍；big＝字放得很大。 */
export function barFit(title: string, room: number, text: number, big: boolean): BarFit {
  const n = title.length;
  const size = n > 16 ? 16 : n > 11 ? 18 : 19;
  const line = n > 16 ? 21 : 25;
  const wide = wideOf(title);
  const each = Math.floor(room / (size * text));
  // 一行放不到三個字，或要排成三行以上（長標題一行夠長時可以三行），就是擠壞了。
  const tight = each < Math.min(Math.ceil(wide), 3) || Math.ceil(wide / each) > (each < 8 ? 2 : 3);
  // 兩三個字的標題（我的、找課）縮小一點就放得下，不為它多佔一行。
  if (tight && big && n < 4 && room >= wide * 22) return { below: false, size: 22, line, fixed: true };
  return { below: tight, size, line, fixed: false };
}
