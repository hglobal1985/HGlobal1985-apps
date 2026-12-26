/** 逐字稿的字多大：A−、A＋ 調，記在這支手機（和舊網站同一個記號，以前調過的人不用再調）。 */
import { createStore, kv } from "@kit/store";

const KEY = "hglobal:learn:synced-font-px";
export const SIZES = [17, 20, 24, 28, 31, 36, 42] as const;
/** 舊網站有 18、21 這些級數：找最接近的一級。 */
export const nearest = (px: number): number => SIZES.reduce((a: number, b) => (Math.abs(b - px) < Math.abs(a - px) ? b : a), SIZES[0]);
const saved = (): number => {
  const n = Number(kv.get(KEY));
  return n > 0 ? nearest(n) : SIZES[0];
};
export const textSize = createStore<number>(saved());
export function resize(step: 1 | -1): void {
  const i = SIZES.indexOf(textSize.get() as (typeof SIZES)[number]) + step;
  const px = SIZES[Math.min(SIZES.length - 1, Math.max(0, i))]!;
  textSize.set(px);
  kv.set(KEY, String(px));
}
