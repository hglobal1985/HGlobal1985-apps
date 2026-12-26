/**
 * 字幕長什麼樣子（純計算，測試看 tests/captions.test.ts）：每個人自己調，全站畫字幕的地方都用這一份。
 * 沒調過的人用 CC_DEFAULT（杜杜龍 2026-12-20 指定的全站預設：36 級、黃字、粗體、粗框線、陰影、沒有底、每支手機都有的黑體）。
 */
import { captionColors as K } from "@kit/theme/tokens.ts";

export type CcFont = "hei" | "yuan" | "ming" | "kai" | "pixel" | "poster";
export type CcStyle = {
  size: number;
  color: string;
  bold: boolean;
  font: CcFont;
  /** 底色的濃淡 0～100（0＝沒有底）。 */
  bg: number;
  /** 框線：0 沒有、1 細、2 粗。 */
  outline: 0 | 1 | 2;
  shadow: boolean;
  /** 字距：0 正常、1 寬。 */
  spacing: 0 | 1;
  pos: "bottom" | "top";
};
export const CC_SIZES = [26, 31, 36, 42, 48] as const;
export const CC_COLORS: readonly { key: string; label: string }[] = [
  { key: K.white, label: "白" }, { key: K.yellow, label: "黃" }, { key: K.sky, label: "淺藍" },
  { key: K.mint, label: "淺綠" }, { key: K.pink, label: "粉紅" }, { key: K.black, label: "黑" },
];
const FALL = '"PingFang TC", "Noto Sans TC", sans-serif';
export const CC_FONTS: Record<CcFont, { label: string; css: string }> = {
  hei: { label: "黑體", css: 'system-ui, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif' },
  yuan: { label: "圓體", css: `"HG Huninn", "Yuanti TC", "jf-openhuninn-2.0", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", ${FALL}` },
  ming: { label: "細明體", css: '"HG Noto Serif TC", "Songti TC", "LiSong Pro", "PMingLiU", "MingLiU", "Noto Serif TC", "Noto Serif CJK TC", serif' },
  kai: { label: "楷體", css: `"HG WenKai TC", "LXGW WenKai TC", "Kaiti TC", "BiauKai", "DFKai-SB", ${FALL}` },
  pixel: { label: "像素體", css: `"HG Cubic 11", "Cubic 11", ${FALL}` },
  poster: { label: "海報體", css: `"HG Lubrifont TC", "WDXL Lubrifont TC", ${FALL}` },
};
export const CC_DEFAULT: CcStyle = { size: 36, color: K.yellow, bold: true, font: "hei", bg: 0, outline: 2, shadow: true, spacing: 0, pos: "bottom" };
/** 一按就套用的範本。 */
export const CC_PRESETS: readonly { key: string; label: string; note: string; style: CcStyle }[] = [
  { key: "classic", label: "經典黑底", note: "白字、半透明黑底", style: { size: 26, color: K.white, bold: true, font: "hei", bg: 72, outline: 0, shadow: false, spacing: 0, pos: "bottom" } },
  { key: "movie", label: "電影黃字", note: "黃字、粗框線、沒有底", style: { size: 31, color: K.yellow, bold: true, font: "hei", bg: 0, outline: 2, shadow: true, spacing: 0, pos: "bottom" } },
  { key: "big", label: "大字清晰", note: "36 級白字、全黑底", style: { size: 36, color: K.white, bold: true, font: "yuan", bg: 100, outline: 0, shadow: false, spacing: 1, pos: "bottom" } },
];

/** 讀出來的不一定對（舊網站存的、別的裝置送來的）：一格一格檢查，不對的用預設。 */
export function ccClean(v: unknown): CcStyle {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof CcStyle, unknown>>;
  const d = CC_DEFAULT;
  const bool = (x: unknown, or: boolean) => (typeof x === "boolean" ? x : or);
  return {
    size: (CC_SIZES as readonly unknown[]).includes(o.size) ? (o.size as number) : d.size,
    color: CC_COLORS.some((c) => c.key === o.color) ? (o.color as string) : d.color,
    bold: bool(o.bold, d.bold),
    font: typeof o.font === "string" && Object.hasOwn(CC_FONTS, o.font) ? (o.font as CcFont) : d.font,
    bg: typeof o.bg === "number" && Number.isFinite(o.bg) ? Math.min(100, Math.max(0, Math.round(o.bg))) : d.bg,
    outline: o.outline === 0 || o.outline === 1 || o.outline === 2 ? o.outline : d.outline,
    shadow: bool(o.shadow, d.shadow),
    spacing: o.spacing === 1 ? 1 : 0,
    pos: o.pos === "top" ? "top" : "bottom",
  };
}
export const sameStyle = (a: CcStyle, b: CcStyle): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 上下兩行要很緊（杜杜龍 2026-12-17）。 */
export const CC_LINE = 1.15;
/**
 * 照播放畫面的大小縮放。手機、電腦照設定的大小；只有「手機直拿、影片矮矮一條」才縮成四分之三。
 * 平板人離得遠，放大到三倍，但最長的一句最多兩行、兩行不超過畫面高的 34%（杜杜龍 2026-12-21）。
 */
export function ccScale(w: number, h: number, size: number, tablet: boolean): number {
  if (!(w > 0) || !(h > 0)) return 1;
  if (tablet) return Math.max(1, Math.min(3, (w - 40) / (9 * size * 1.06), (h * 0.34) / (2 * CC_LINE * size)));
  return w < 600 && h < 240 ? 0.75 : 1;
}
/** 黑字的框線、陰影、底色反過來用白的。 */
const back = (s: CcStyle): string => (s.color === K.black ? "255,255,255" : "0,0,0");
/** 畫在網頁上的樣式；框線先畫、字後畫，字不會被吃細；陰影不模糊，邊緣是利的。 */
export function ccCss(s: CcStyle, px: number): Record<string, string | number | undefined> {
  const line = s.outline === 1 ? Math.max(2, px / 10) : Math.max(3, px / 5.5);
  return {
    color: s.color, fontFamily: CC_FONTS[s.font].css, fontWeight: s.bold ? "700" : "400", fontSize: px, lineHeight: `${Math.round(px * CC_LINE)}px`, letterSpacing: s.spacing ? px * 0.08 : 0,
    ...(s.outline ? { WebkitTextStroke: `${line.toFixed(1)}px rgb(${back(s)})`, paintOrder: "stroke fill", strokeLinejoin: "round" } : {}),
    textShadow: s.shadow ? `0 ${Math.max(2, Math.round(px / 14))}px 0 rgba(${back(s)},.9)` : "none",
    ...(s.bg ? { backgroundColor: `rgba(${back(s)},${s.bg / 100})`, paddingTop: px * 0.17, paddingBottom: px * 0.17, paddingLeft: px * 0.5, paddingRight: px * 0.5, borderRadius: px / 3 } : {}),
    textSizeAdjust: "100%", WebkitTextSizeAdjust: "100%",
  };
}
