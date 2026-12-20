import { IS_TABLET } from "@/theme/ui-scale";
import { useSyncExternalStore } from "react";

/**
 * 字幕樣式（杜杜龍 2026-12-17「字幕設定」）：每個人（會員與訪客都可以）自己調 CC 字幕長什麼樣子，記在這台裝置的瀏覽器；
 * 登入的會員另外存一份在伺服器（`/me/cc-style`），同一個帳號在每台裝置都一樣（杜杜龍 2026-12-17，同步在 apps/mobile 的 `CaptionStyleSync`）。
 * 全站所有畫字幕的地方（課程與儲存櫃播放器、全螢幕檢視視窗、設定頁的即時預覽）都用 `CaptionText` 讀這一份，不可另寫樣式。
 * 沒調過的人（會員與訪客）一律用 CAPTION_DEFAULT：36 級黃字、粗框線、陰影、沒有底、黑體（杜杜龍 2026-12-20 指定為全站唯一預設；字體用每台手機都有的系統黑體）。
 */
export type CaptionFont = "hei" | "yuan" | "ming" | "kai" | "pixel" | "poster";
export type CaptionStyle = {
  /** 字體大小（px，CAPTION_SIZES 其中一個）；null＝預設（CAPTION_SIZES 第一個）。 */
  size: number | null;
  color: string;
  bold: boolean;
  font: CaptionFont;
  /** 底色的不透明度 0～100（0＝沒有底）。 */
  bg: number;
  /** 框線：0 無、1 細、2 粗。 */
  outline: 0 | 1 | 2;
  shadow: boolean;
  /** 字距：0 正常、1 寬。 */
  spacing: 0 | 1;
  pos: "bottom" | "top";
};
/** 字幕字體大小五級（px）。杜杜龍 2026-12-17：從原本的「特大」起跳、更小的全部刪除，預設＝第一級；畫面上的選項直接顯示數字。 */
export const CAPTION_SIZES = [26, 31, 36, 42, 48];
export const CAPTION_COLORS: { key: string; label: string }[] = [
  { key: "#ffffff", label: "白" },
  { key: "#ffe14d", label: "黃" },
  { key: "#7ee0ff", label: "淺藍" },
  { key: "#8cf09a", label: "淺綠" },
  { key: "#ffb3d1", label: "粉紅" },
  { key: "#111111", label: "黑" },
];
export const CAPTION_FONTS: Record<CaptionFont, { label: string; css: string }> = {
  hei: { label: "黑體", css: 'system-ui, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif' },
  yuan: { label: "圓體", css: '"HG Huninn", "Yuanti TC", "jf-openhuninn-2.0", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", "Varela Round", "PingFang TC", "Noto Sans TC", sans-serif' },
  ming: { label: "細明體", css: '"HG Noto Serif TC", "Songti TC", "LiSong Pro", "PMingLiU", "MingLiU", "Noto Serif TC", "Noto Serif CJK TC", "Source Han Serif TC", serif' },
  // 杜杜龍 2026-12-17 加到六款，風格要差很多：楷書、像素點陣字、窄長海報字（手寫體和楷體看起來一樣，杜杜龍要求拿掉）（都是 SIL OFL 開源字，裝置沒有就自動下載）。
  kai: { label: "楷體", css: '"HG WenKai TC", "LXGW WenKai TC", "Kaiti TC", "BiauKai", "DFKai-SB", "PingFang TC", "Noto Sans TC", serif' },
  pixel: { label: "像素體", css: '"HG Cubic 11", "Cubic 11", "PingFang TC", "Noto Sans TC", sans-serif' },
  poster: { label: "海報體", css: '"HG Lubrifont TC", "WDXL Lubrifont TC", "PingFang TC", "Noto Sans TC", sans-serif' },
};
/** 全站預設字幕（杜杜龍 2026-12-20：照他自己的設定＝36 級、黃字、粗體、粗框線、陰影、沒有底，但字體用系統內建黑體，所有手機都通用、不用下載字型）。 */
export const CAPTION_DEFAULT: CaptionStyle = { size: 36, color: "#ffe14d", bold: true, font: "hei", bg: 0, outline: 2, shadow: true, spacing: 0, pos: "bottom" };
/** 三種範本（一按套用）。 */
export const CAPTION_PRESETS: { key: string; label: string; note: string; style: CaptionStyle }[] = [
  { key: "classic", label: "經典黑底", note: "白字、半透明黑底", style: { size: 26, color: "#ffffff", bold: true, font: "hei", bg: 72, outline: 0, shadow: false, spacing: 0, pos: "bottom" } },
  { key: "movie", label: "電影黃字", note: "黃字、粗框線、沒有底", style: { size: 31, color: "#ffe14d", bold: true, font: "hei", bg: 0, outline: 2, shadow: true, spacing: 0, pos: "bottom" } },
  { key: "big", label: "大字清晰", note: "36 級白字、全黑底", style: { size: 36, color: "#ffffff", bold: true, font: "yuan", bg: 100, outline: 0, shadow: false, spacing: 1, pos: "bottom" } },
];

const KEY = "hglobal:learn:cc-style";
const clean = (v: unknown): CaptionStyle => {
  const o = (v && typeof v === "object" ? v : {}) as Partial<CaptionStyle>;
  const d = CAPTION_DEFAULT;
  return {
    // 以前存的是「第幾級」（0～5），那些級距已經刪除：一律回到預設
    size: typeof o.size === "number" && CAPTION_SIZES.includes(o.size) ? o.size : d.size,
    color: CAPTION_COLORS.some((c) => c.key === o.color) ? o.color! : d.color,
    bold: typeof o.bold === "boolean" ? o.bold : d.bold,
    font: typeof o.font === "string" && o.font in CAPTION_FONTS ? (o.font as CaptionFont) : "hei",
    bg: typeof o.bg === "number" ? Math.min(100, Math.max(0, Math.round(o.bg))) : d.bg,
    outline: o.outline === 0 || o.outline === 1 || o.outline === 2 ? o.outline : d.outline,
    shadow: typeof o.shadow === "boolean" ? o.shadow : d.shadow,
    spacing: o.spacing === 1 ? 1 : 0,
    pos: o.pos === "top" ? "top" : "bottom",
  };
};
const read = (): CaptionStyle => {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? clean(JSON.parse(raw)) : CAPTION_DEFAULT;
  } catch {
    return CAPTION_DEFAULT;
  }
};
let current: CaptionStyle | null = null;
const listeners = new Set<() => void>();
const get = () => (current ??= read());
/** 目前的樣式（連續快按時用它當基準，才不會蓋掉上一下的修改）。 */
export const getCaptionStyle = get;

export function setCaptionStyle(next: CaptionStyle) {
  current = clean(next);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 存不了就只在這次有效 */
  }
  listeners.forEach((l) => l());
}
/** 樣式變了就通知（帳號同步用：apps/mobile 的 CaptionStyleSync）。回傳取消訂閱。 */
export const onCaptionStyleChange = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export function useCaptionStyle(): CaptionStyle {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), get, () => CAPTION_DEFAULT);
}
export const sameCaptionStyle = (a: CaptionStyle, b: CaptionStyle) => JSON.stringify(a) === JSON.stringify(b);

/** 字是深色（黑字）嗎：底色與框線要反過來用白色。 */
export const captionDark = (st: CaptionStyle) => st.color === "#111111";
/** 實際字體大小（px）。後台的「字幕字體大小 1～3 級」已不再使用（杜杜龍 2026-12-17：預設就是 26），參數留著只是相容舊呼叫。 */
export const captionPx = (st: CaptionStyle, _adminSize?: number) => st.size ?? CAPTION_DEFAULT.size ?? CAPTION_SIZES[0];
/** 播放畫面比這個寬度窄＝直式手機。 */
export const CAPTION_NARROW = 600;
/** 播放畫面比這個高度矮＝縮小狀態的小播放視窗（頁面往上滑到頂時播放器縮到最矮，約 150）。 */
export const CAPTION_SHORT = 240;
/** 小播放視窗的字幕縮成設定大小的幾倍（杜杜龍 2026-12-17：縮一半太小，改 75%）。 */
export const CAPTION_NARROW_SCALE = 0.75;
/**
 * 字幕縮放比例（杜杜龍 2026-12-17 第三次說明後定案）：手機、電腦一律照設定的字體大小（比例 1），包含一開始比較大的播放器、橫式全螢幕；
 * 只有「直式手機＋播放器縮到最矮的小視窗」（頁面往上滑到頂的狀態）才縮成 75%。寬高不知道（0）＝不縮放。
 *
 * 平板另外放大（杜杜龍 2026-12-21 iPad 回報「字幕預設的字體大小要再放大三倍」，取代上面「平板也是比例 1」）：
 * iPad 的畫面大、人離得遠，設定的字級（預設 36）顯得太小。目標是設定字級的 CAPTION_TABLET_MAX（3）倍，
 * 但字幕不可以蓋掉整個畫面，所以再照播放畫面的大小封頂：最長的一句（後台設定每句最多 18 個字）最多排成兩行、
 * 兩行加起來不超過畫面高度的 34%。實際結果：iPad 直式約 2.3 倍、橫式分欄約 1.5 倍、橫式全螢幕 3 倍。px＝設定的字級。
 */
export const CAPTION_TABLET_MAX = 3;
const CAPTION_TABLET_LINE_CHARS = 9; // 18 個字排成兩行，一行 9 個字
export function captionScale(boxWidth: number, boxHeight = 0, px = 0): number {
  if (IS_TABLET && boxWidth > 0 && px > 0) {
    const byWidth = (boxWidth - 40) / (CAPTION_TABLET_LINE_CHARS * px * 1.06); // 1.06＝字距與框線的餘裕
    const byHeight = boxHeight > 0 ? (boxHeight * 0.34) / (2 * CAPTION_LINE_HEIGHT * px) : CAPTION_TABLET_MAX;
    return Math.max(1, Math.min(CAPTION_TABLET_MAX, byWidth, byHeight));
  }
  return boxWidth > 0 && boxWidth < CAPTION_NARROW && boxHeight > 0 && boxHeight < CAPTION_SHORT ? CAPTION_NARROW_SCALE : 1;
}
/** 字幕上下兩行的行距（字體大小的倍數）：要很緊密（杜杜龍 2026-12-17）。 */
export const CAPTION_LINE_HEIGHT = 1.15;
/** 底色（沒有底＝undefined）。 */
export const captionBg = (st: CaptionStyle) => (st.bg > 0 ? `rgba(${captionDark(st) ? "255,255,255" : "0,0,0"},${st.bg / 100})` : undefined);
/**
 * 框線（網頁）：一條實心的外框線（杜杜龍 2026-12-17：原本用 12 層影子疊出來的框線邊緣有刺刺的毛邊、又吃效能，改成最單純的一條實線）。
 * 用瀏覽器內建的文字描邊，先畫框線再畫字（paint-order），字本身不會被框線吃細。
 */
export function captionStroke(st: CaptionStyle, px: number): Record<string, string> | null {
  if (!st.outline) return null;
  const w = st.outline === 1 ? Math.max(2, px / 10) : Math.max(3, px / 5.5);
  return { WebkitTextStroke: `${w.toFixed(1)}px ${captionDark(st) ? "#fff" : "#000"}`, paintOrder: "stroke fill", strokeLinejoin: "round" };
}
/**
 * 陰影（網頁用的 text-shadow，只有一層）。邊緣一律清楚、不暈開（杜杜龍 2026-12-21 iPad 回報「字幕外框不要模糊」）：
 * 原本陰影有一圈字級 1/5 的模糊，疊在框線外面看起來像外框糊掉；改成不模糊的實心陰影（往下位移一點點），框線與陰影的邊都是利的。
 */
export function captionTextShadow(st: CaptionStyle, px: number): string | undefined {
  return st.shadow ? `0 ${Math.max(2, Math.round(px / 14))}px 0 rgba(${captionDark(st) ? "255,255,255" : "0,0,0"},0.9)` : undefined;
}
