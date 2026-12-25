/** 網站健康、花費、備份（前後端共用的格式和純計算）。 */

/**
 * 會員真的感受到的速度：每量到一次，只把落在哪一格的次數加一，不存是誰。
 * 格子照倍數分（每格多 19%），最快 50 毫秒、最慢約 51 秒；要「一半的人幾秒」時從格子算回來。
 */
export const SPEED_KINDS = { open: "打開網站到看見畫面", play: "按下去到影片開始動", page: "換一頁" } as const;
export type SpeedKind = keyof typeof SPEED_KINDS;
export const speedBox = (ms: number): number => Math.min(40, Math.max(0, Math.round(4 * Math.log2(Math.max(ms, 50) / 50))));
export const boxMs = (b: number): number => Math.round(50 * 2 ** (b / 4));
/** 格子 → 有 p 這麼多比例的人比幾秒快（p=0.5＝一半的人）；沒有資料回 null。 */
export function speedAt(boxes: readonly { b: number; n: number }[], p: number): number | null {
  const all = boxes.reduce((a, x) => a + x.n, 0);
  if (!all) return null;
  let left = all * p;
  for (const x of [...boxes].sort((a, b) => a.b - b.b)) if ((left -= x.n) <= 0) return Math.round(boxMs(x.b) / 100) / 10;
  return null;
}
