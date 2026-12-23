/**
 * 「寰宇行動大學」標題的顏色（BrandTitle 與 LINE 引導頁共用同一份；不依賴 react-native）。
 */
/** 寰宇 logo 的色系：深綠 → 橄欖 → 橘 → 金黃 → 鮭粉 → 回到深綠。淺色模式用較深的色階、深色模式用較亮的色階。 */
export const LIGHT = ["#0c603c", "#486c48", "#cc6c0c", "#a86408", "#486c48", "#0c603c"]; // 規範色：主綠、橄欖、橘、警示橘褐
export const DARK = ["#cee49f", "#8fae78", "#f0a050", "#f2c063", "#8fae78", "#cee49f"]; // 品牌標題專用的深色模式流動色階（規範 2.0 的 brandFlow，不是介面色）
export const TEXT = "寰宇行動大學";

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;

/** 第 i 個字在時間 t（0～1）的底色：沿 logo 色系流動（不含反光）。 */
const flowAt = (palette: string[], t: number, i: number, n: number) => {
  const u = (t + (i / n) * 0.6) % 1;
  const pos = u * (palette.length - 1);
  const k = Math.min(Math.floor(pos), palette.length - 2);
  return mix(hex(palette[k]), hex(palette[k + 1]), pos - k);
};
export const flowColor = (palette: string[], t: number, i: number, n: number) => rgb(flowAt(palette, t, i, n));

/** 第 i 個字在時間 t（0～1）的顏色：基底色沿 logo 色系流動，再疊上一道由左掃到右的「反光」（顏色被拉向白色）。 */
export function colorAt(palette: string[], shine: number[], t: number, i: number, n: number): { color: string; glow: number } {
  const base = flowAt(palette, t, i, n);
  const x = i / (n - 1);
  const center = t * 1.5 - 0.25; // 反光帶的位置：從左側外面掃到右側外面
  const glint = Math.max(0, 1 - Math.abs(x - center) / 0.2);
  return { color: rgb(mix(base, shine, 0.9 * glint)), glow: glint };
}
/** 反光色：深色模式用白光；淺色模式背景是米白，白光會看不見，改用亮金色。 */
export const shineOf = (dark: boolean) => (dark ? [255, 255, 255] : [242, 220, 39]);
export const glowOf = (dark: boolean) => (dark ? "rgba(255,255,255,0.95)" : "rgba(255,196,0,0.9)");
