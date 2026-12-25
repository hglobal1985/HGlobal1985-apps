/** 字體放大、平板放大的計算（純計算，測試看 tests/fit.test.ts）。 */

/** 觸控平板（螢幕短邊 600 以上）：字、圖示按鈕、間距各自的倍數。杜杜龍 2026-12-21：iPad 的字要明顯比手機大。 */
export const TABLET = { text: 1.6, ui: 1.3, space: 1.35 } as const;
export const SIZE_MIN = 1;
/** 簡單畫面的字最大放到 220%（杜杜龍決定）。 */
export const SIZE_MAX = 2.2;
export const SIZE_STEP = 0.1;
/** 一般畫面跟著手機字體時，最多放大到這裡（再大版面會擠壞；要更大請開簡單畫面）。 */
export const FOLLOW_MAX = 1.5;

export type FitInput = {
  /** 觸控平板。 */
  tablet: boolean;
  /** 有沒有開「簡單畫面」。 */
  simple: boolean;
  /** 簡單畫面裡自己調的字體倍數。 */
  size: number;
  /** 要不要跟著手機的字體設定。 */
  follow: boolean;
  /** 手機系統的字體倍數（量不到就是 1）。 */
  system: number;
};
export type Fit = { text: number; ui: number; space: number };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** 這台裝置現在的放大倍數。 */
export function fitOf(i: FitInput): Fit {
  const base = i.tablet ? TABLET : { text: 1, ui: 1, space: 1 };
  const system = i.follow && Number.isFinite(i.system) ? Math.max(1, i.system) : 1;
  if (!i.simple) return { text: round(base.text * clamp(system, 1, FOLLOW_MAX)), ui: base.ui, space: base.space };
  // 簡單畫面：自己調的和手機的字體取大的那一個，不互相乘（乘起來會大到離譜）。
  const text = clamp(Math.max(i.size, system), SIZE_MIN, SIZE_MAX);
  // 按鈕和圖示跟著長大，但長得比字慢，才不會一個畫面只剩兩顆按鈕。
  const ui = 1 + (text - 1) * 0.55;
  return { text: round(Math.max(base.text, text)), ui: round(Math.max(base.ui, ui)), space: round(Math.max(base.space, 1 + (text - 1) * 0.25)) };
}

/** 字級和行高乘上倍數（行高取整數，避免一行一行對不齊）。 */
export const scaled = (n: number, k: number): number => Math.round(n * k * 2) / 2;
