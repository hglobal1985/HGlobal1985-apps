/**
 * 引導頁的標題：logo 色系的顏色慢慢流動，再有一道光由左掃到右。
 * 幾份疊在一起淡入淡出，不必每一格重新上色（舊手機才不會頓）。
 */
import { LOGO, TITLE } from "./words.ts";

/** 深綠 → 橄欖 → 橘 → 金黃 → 回到深綠；深色模式用亮一點的。 */
const LIGHT = ["#0c603c", "#486c48", "#cc6c0c", "#a86408", "#486c48", "#0c603c"];
const DARK = ["#cee49f", "#8fae78", "#f0a050", "#f2c063", "#8fae78", "#cee49f"];
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** 第 i 個字在時間 t（0～1）的顏色。 */
function flow(list: string[], t: number, i: number): string {
  const pos = ((t + (i / TITLE.length) * 0.6) % 1) * (list.length - 1);
  const k = Math.min(Math.floor(pos), list.length - 2);
  const [a, b] = [hex(list[k]!), hex(list[k + 1]!)];
  return `rgb(${a.map((v, n) => Math.round(v + (b[n]! - v) * (pos - k))).join(",")})`;
}
export function titleHtml(dark: boolean): string {
  const list = dark ? DARK : LIGHT;
  // 光的顏色：淺色模式底是米白，白光會看不見，改用亮金色。
  const [shine, glow] = dark ? ["255,255,255", "rgba(255,255,255,.95)"] : ["242,220,39", "rgba(255,196,0,.9)"];
  const row = (cls: string, css: (i: number) => string) => `<i class="${cls}">${[...TITLE].map((ch, i) => `<b style="${css(i)}">${ch}</b>`).join("")}</i>`;
  return `<div><img class="og-lo" src="${LOGO}" alt=""/><div class="og-tt" aria-hidden="true">${row("og-f1", (i) => `color:${flow(list, 0, i)}`)}${row("og-f2", (i) => `color:${flow(list, 0.5, i)}`)}${row("og-g", (i) => `color:rgb(${shine});text-shadow:0 0 10px ${glow};animation-delay:${(0.1 + i * 0.5).toFixed(1)}s`)}</div></div>`;
}
