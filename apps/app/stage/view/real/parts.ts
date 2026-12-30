/**
 * 伺服器先畫的第一個畫面用的小零件：字、圖示、封面、進度圈。
 * App 還在下載時就看得到真的內容（docs/new/09-速度.md：首頁、課程頁 1.5 秒內）；App 好了整塊換掉，
 * 所以長相、大小要照 packages/kit 的元件，換手時才看不出來。每一個都是純函式：給資料、回一段網頁碼。
 */
import type { Pic } from "../../../../../packages/shared/src/content.ts";
import type { Ribbons } from "../../../../../packages/shared/src/settings/ribbons.ts";
import { tints, type Tint } from "../../../../../packages/kit/src/theme/tokens.ts";
import { coverText } from "../../../../../packages/kit/src/theme/cover-art.ts";
import { fitBlock } from "../../../../../packages/kit/src/ui/fit-line.ts";
import { sized, widthFor, ytThumb } from "../../../../../packages/kit/src/ui/media-url.ts";
import { thinDot } from "../../../../../packages/shared/src/text.ts";
import { esc, url } from "../text.ts";

export type Draw = {
  /** 圖示名稱 → SVG 內容（打包時放進 shell.json）；沒有的位置先空著。 */
  icons: Readonly<Record<string, string>>;
  /** 蘋果的手機平板（分享圖示不一樣）。 */
  ios: boolean;
  /** 台灣的今天。 */
  today: string;
  /** 卡片上的標記：後台決定寫什麼、要不要出現。 */
  tags?: Ribbons;
  /** 正在過節：全站換成哪一款佈景。 */
  skin?: string;
};
const BOX = (name: string) => (name.startsWith("ph-") ? 256 : name.startsWith("hg-") ? 24 : 512);
/** 圖示：size 會跟著平板、簡單畫面放大；color 不給就跟旁邊的字一樣。 */
export const ic = (o: Draw, name: string, size: number, color = ""): string => `<svg class="i" viewBox="0 0 ${BOX(name)} ${BOX(name)}" style="--z:${size}${color ? `;color:${color}` : ""}">${o.icons[name] ?? ""}</svg>`;
/** 一段字。cls：t0 大標題 23、t1 20、t2 17、t3 16 粗、t4 16、t5 14、t6 13、t7 12 粗；m 灰字；c1～c3 最多幾行。 */
export const p = (cls: string, words: string, css = ""): string => (words ? `<p class="${cls}"${css ? ` style="${css}"` : ""}>${esc(thinDot(words))}</p>` : "");
/** 有網址的整塊可以按：App 還沒好也到得了那一頁。 */
export const box = (cls: string, inner: string, href = "", css = ""): string => {
  const at = `class="${cls}"${css ? ` style="${css}"` : ""}`;
  return href ? `<a ${at} href="${esc(url(href))}">${inner}</a>` : `<div ${at}>${inner}</div>`;
};
/** 分區標題的顏色（淺色、深色）；main＝佈景的標題色。 */
export const tint = (name: Tint): string => (name === "main" ? "--ti:var(--hx);--tn:var(--hx)" : `--ti:${tints[name][0]};--tn:${tints[name][1]}`);

export const bar = (value: number, css = ""): string => `<div class="pb"${css ? ` style="${css}"` : ""}><i style="width:${Math.round(Math.min(1, Math.max(0, value || 0)) * 1000) / 10}%"></i></div>`;
/** 進度圈，中間放東西。 */
export function ring(value: number, size: number, stroke: number, color: string, inner: string): string {
  const v = Math.min(1, Math.max(0, value || 0));
  const r = (size - stroke) / 2;
  const round = 2 * Math.PI * r;
  const circle = (more: string) => `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" ${more}/>`;
  return `<div class="rg" style="--z:${size}"><svg viewBox="0 0 ${size} ${size}">${circle('style="stroke:var(--tk)"')}${v ? circle(`style="stroke:${color}" stroke-linecap="round" stroke-dasharray="${(round * v).toFixed(1)} ${round.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"`) : ""}</svg>${inner}</div>`;
}

/** 圖：網址和 App 要的同一個，App 接手時不用再下載一次。w＝在畫面上大約多寬。 */
export function img(pic: Pick<Pic, "src" | "rect" | "y">, w: number, how = ""): string {
  const need = pic.rect ? w / Math.max(0.2, pic.rect.w) : w;
  const src = url(ytThumb(sized(pic.src, widthFor(need, 2)), need));
  if (!src) return "";
  const at = pic.rect
    ? `position:absolute;left:0;top:0;width:${100 / pic.rect.w}%;height:auto;transform:translate(${-pic.rect.x * 100}%,${-pic.rect.y * 100}%)`
    : `object-position:50% ${Math.round((pic.y ?? 0.5) * 100)}%`;
  const tag = `<img src="${esc(src)}" alt="" decoding="async" style="${at}"${how}>`;
  return pic.rect ? `<div class="rc">${tag}</div>` : tag;
}
/** 封面：有圖放圖，沒有圖用佈景的風景加上名稱（kit 的 ui/text-cover.tsx）。w＝多寬（還沒放大的）。 */
export function cover(o: { pic: Pic | null; title: string; tint?: string; w: number; when?: { label: string; over: boolean } | null; time?: string; lock?: string | null; progress?: number; radius?: number }, d: Draw): string {
  const small = o.w < 190;
  const h = (o.w * 9) / 16;
  const pad = Math.max(6, o.w * 0.06);
  const top = o.when ? (small ? 18 : 26) : 0;
  const [max, min] = coverText(o.w);
  const size = fitBlock(o.title, o.w - pad * 2, h - pad - top, max, min);
  const face = o.pic ? img(o.pic, o.w, ' fetchpriority="low"') : `<div class="tc" style="--z:${(size / o.w * 100).toFixed(2)};padding:${top}px 6% 0">${esc(o.title)}</div>`;
  const when = o.when ? `<b class="wh${small ? " sm" : ""}${o.when.over ? " ov" : ""}">${esc(o.when.label)}</b>` : "";
  const lock = o.lock ? `<div class="lk">${ic(d, "lock-closed", small ? 20 : 34)}${p(small ? "t7 c2" : "t5", o.lock, small ? "" : "font-weight:700")}</div>` : "";
  return `<div class="cv"${o.radius ? ` style="border-radius:${o.radius}px"` : ""}>${face}${when}${lock}${o.time ? `<b class="dk" style="bottom:${o.progress ? 10 : 6}px">${esc(o.time)}</b>` : ""}${o.progress ? bar(o.progress, "position:absolute;left:0;right:0;bottom:0;--pc:var(--go);--z:5") : ""}</div>`;
}
/** 卡片裡的一列：方格圖示、兩行字、右邊的箭頭。 */
export const listRow = (d: Draw, o: { icon: string; color?: string; title: string; sub?: string; href?: string; line?: boolean; dense?: boolean }): string =>
  box(`lr${o.line ? " ln" : ""}${o.dense ? " de" : ""}`, `<span class="sq">${ic(d, o.icon, 22, o.color ?? "var(--ac)")}</span><div class="g">${p(`${o.sub ? "t3" : "t4"} c2`, o.title)}${p("t5 m c2", o.sub ?? "")}</div>${o.dense && !o.href ? "" : ic(d, "chevron-forward", 20, "var(--mu)")}`, o.href);
