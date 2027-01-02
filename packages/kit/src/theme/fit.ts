/** 字體放大、平板放大的計算（純計算，測試看 tests/fit.test.ts）。 */

/** 觸控平板（螢幕短邊 600 以上）：字、圖示按鈕、間距各自的倍數。杜杜龍 2026-12-21：iPad 的字要明顯比手機大。 */
export const TABLET = { text: 1.6, ui: 1.3, space: 1.35 } as const;
/** 用滑鼠的電腦：字放大多少（%），後台「開關和數字」可以改。杜杜龍 2026-12-31：手機、平板剛剛好，只有電腦的字太小。 */
export const DESK_TEXT = 130;
/** 電腦的字放大 text 倍：按鈕、間距跟著長大，但長得比字慢，畫面才不會鬆掉。 */
const deskFit = (text: number): Fit => ({ text, ui: 1 + (text - 1) * 0.5, space: 1 + (text - 1) * 0.4 });
/** 想一次看多一點的人，字可以縮到 70%（按鈕不跟著縮，才按得到）。 */
export const SIZE_MIN = 0.7;
/** 簡單畫面的字最大放到 220%（杜杜龍決定）。 */
export const SIZE_MAX = 2.2;
/** 一般畫面最多放大到這裡（再大版面會擠壞；要更大請開簡單畫面）。 */
export const PLAIN_MAX = 1.5;
/** 剛打開簡單畫面時的字。 */
export const SIMPLE_START = 1.5;
export const SIZE_STEP = 0.1;

export type FitInput = {
  /** 觸控平板。 */
  tablet: boolean;
  /** 用滑鼠的電腦：字放大幾倍（1.3）；手機、平板不給。 */
  desk?: number;
  /** 有沒有開「簡單畫面」。 */
  simple: boolean;
  /** 自己調的字體倍數。 */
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
  const base = i.tablet ? TABLET : deskFit(i.desk || 1);
  const system = i.follow && Number.isFinite(i.system) ? i.system : 1;
  // 自己調的和手機的字體取大的那一個，不互相乘（乘起來會大到離譜）；手機沒有放大時照自己調的，才縮得小。
  const own = Number.isFinite(i.size) ? i.size : 1;
  const more = clamp(system > 1 ? Math.max(own, system) : own, SIZE_MIN, i.simple ? SIZE_MAX : PLAIN_MAX) - 1;
  const grow = Math.max(0, more);
  // 按鈕和圖示跟著長大，但長得比字慢，才不會一個畫面只剩兩顆按鈕。平板、電腦的字本來就比較大，只再加一半。
  const half = i.tablet || (i.desk ?? 1) > 1 ? 0.5 : 1;
  return { text: round(base.text * (1 + more * half)), ui: round(base.ui * (1 + grow * half * 0.55)), space: round(base.space * (1 + grow * half * 0.25)) };
}

/** 平板的一欄除以字的倍數還有這麼寬，就和一般手機沒放大時一樣寬鬆，不用改成「字很大」的排法。 */
const ROOMY = 380;
/**
 * 字已經放得很大：一行放不下幾個字，標題要多給兩行，並排的改成一個一個往下排。
 * 平板還要看寬度（room＝一欄大約多寬）：直拿時整個畫面只有一欄，字放大了還是很寬，照平常的排法才整齊（2026-01-02）。
 */
export const isBig = (fit: Fit, tablet: boolean, desk = 1, room = 0): boolean => (tablet ? fit.text >= TABLET.text * 1.2 && room / fit.text < ROOMY : fit.text >= (desk > 1 ? desk * 1.2 : 1.4));

/** 字級和行高乘上倍數（行高取整數，避免一行一行對不齊）。 */
export const scaled = (n: number, k: number): number => Math.round(n * k * 2) / 2;

/**
 * 主選單放大幾倍（杜杜龍 2026-12-27：直式手機的比例最好；平板兩側的帽子、返回箭頭、數字太小，電腦整排都太小）。
 * bar＝整排的高度和圖示、text＝字、pin＝掛在按鈕上的小東西（佈景的裝飾、返回箭頭、未讀數字）：平板、電腦的按鈕比較寬，小東西要再大一點才像手機的比例。
 * 電腦的字已經整個放大過（deskFit），這裡只再加一點點。
 */
export function navFit(fit: Fit, tablet: boolean, desk: boolean): { bar: number; text: number; pin: number } {
  const mouse = desk && !tablet;
  const bar = fit.ui * (mouse ? 1.15 : 1);
  return { bar: round(bar), text: round(fit.text * (mouse ? 1.05 : 1)), pin: round(bar * (tablet || desk ? 1.25 : 1)) };
}
