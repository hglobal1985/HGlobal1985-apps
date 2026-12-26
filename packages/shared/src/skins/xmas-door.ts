/**
 * 「雪夜耶誕」的登入頁（佈景第⑱樣）：會員中心自己的網頁（第三方帳號登入、第一次填資料、請再試一次），像用寰宇帳號登入繁星回聲就是走這幾頁。
 * 那邊不准在標籤裡直接寫樣式，所以全部寫在 css，圖裡面的 style 拿掉。三家登入按鈕的顏色和標誌照各家規定，不動。
 */
import { FLAKE, SLEIGH, SNOWMAN, TOWN, TRAIN } from "./xmas-pics.ts";
import { XMAS_MOON, XMAS_STARS } from "./xmas-sky.ts";
import { XMAS_MOVES } from "./xmas-moves.ts";
import { LIGHTS } from "./xmas.ts";

const bare = (svg: string): string => svg.replace(/ style="[^"]*"/g, "");
const N = 22;
const r = (i: number, k: number): number => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
const flakes = Array.from({ length: N }, (_, i) => {
  const [big, secs] = [r(i, 12.9898), 9 + r(i, 78.233) * 9];
  const size = i % 3 ? 7 + big * 12 : 4 + big * 5;
  return `.xf>:nth-child(${i + 1}){left:${(((i * 0.618) % 1) * 100).toFixed(1)}%;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px;opacity:${(0.5 + big * 0.45).toFixed(2)};animation-duration:${secs.toFixed(1)}s;animation-delay:-${(r(i, 39.425) * secs).toFixed(1)}s}`;
}).join("");

export const XMAS_DOOR = {
  html: `<div class="xf" aria-hidden="true">${Array.from({ length: N }, (_, i) => `<b data-x="fall${i % 3}">${i % 3 ? bare(FLAKE) : ""}</b>`).join("")}</div><div class="xs" aria-hidden="true"><i>${bare(XMAS_STARS)}</i><u>${bare(XMAS_MOON)}</u><s data-x="sleigh">${bare(SLEIGH)}</s><em>${bare(TOWN(true))}</em><s class="tn" data-x="train">${bare(TRAIN)}</s><q>${bare(SNOWMAN)}</q></div>`,
  css: `:root{color-scheme:dark;--bg:#10273F;--card:#17324A;--soft:#1D3C57;--line:#4A6C89;--text:#FFFFFF;--dim:#D5E3EE;--main:#C8303B;--link:#FFE08A;--red:#FFB4AE}
html{background:#10273F}body{background:linear-gradient(#0B1B30,#1B4059 62%,#28587A) fixed;min-height:100vh}
main{position:relative;z-index:1;padding-bottom:170px}main.wide{padding-bottom:28px}
.btn.red{background:#B3261E;border-color:#B3261E}.btn:not(.plain):not(.line):not(.apple):not(.google){box-shadow:0 0 0 3px #ffffff2e}
.xf,.xs{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.xf>b{position:absolute;top:0;color:#DCEAF5}.xf>b:nth-child(3n+1){background:#fff;border-radius:50%;transform:translateY(-40px)}.xf svg,.xs svg{display:block;overflow:visible}
.xs:before{content:"";position:absolute;left:0;right:0;top:0;height:${LIGHTS.h}px;background:url("${LIGHTS.src}") 0 0/${LIGHTS.w}px ${LIGHTS.h}px repeat-x}
.xs>*{position:absolute;display:block;text-decoration:none;font-style:normal;quotes:none}.xs>i{left:0;right:0;top:0;height:90px}.xs>u{right:22px;top:34px;width:62px;height:62px}
.xs>s{left:0;top:11%;width:100%}.xs>s>svg{width:150px;height:44px}.xs>em{left:0;right:0;bottom:0;height:150px}.xs>.tn{top:auto;bottom:6px}.xs>.tn>svg{width:150px;height:37px}
.xs>q{left:calc(50% + 96px);bottom:24px;width:56px;height:70px}.xs>q:before,.xs>q:after{content:none}
${XMAS_MOVES}${flakes}`,
} as const;
