/**
 * 「台北 101 煙火夜」的登入頁（佈景第⑱樣）：會員中心自己的網頁（第三方帳號登入、第一次填資料、請再試一次），像用寰宇帳號登入繁星回聲就是走這幾頁。
 * 那邊不准在標籤裡直接寫樣式，所以全部寫在 css，圖裡面的 style 拿掉。三家登入按鈕的顏色和標誌照各家規定，不動。
 */
import { NYE_MOVES } from "./moves.ts";
import { GLITTER } from "./paint.ts";
import { BOOMS, CITY, ROCKET, STARS } from "./pics.ts";

const bare = (svg: string): string => svg.replace(/ style="[^"]*"/g, "");
/** 每一朵：左、上（百分比）、多大、哪一個顏色、幾秒一輪、晚幾秒。 */
const SHOTS = [[16, 20, 130, 1, 6.4, -0.6], [84, 15, 150, 0, 7.3, -3], [50, 9, 110, 2, 8.1, -5.4], [93, 46, 96, 3, 8.9, -7.4], [7, 50, 92, 4, 9.6, -2.2]] as const;
const shots = SHOTS.map(([x, y, size, , secs, late], i) => `.nf>:nth-child(${i + 1}){left:${x}%;top:${y}%}.nf>:nth-child(${i + 1})>*{animation-duration:${secs}s;animation-delay:${late}s}.nf>:nth-child(${i + 1})>b{left:${-size / 2}px;top:${-size / 2}px;width:${size}px;height:${size}px}`).join("");

export const DOOR = {
  html: `<div class="nx" aria-hidden="true"><i>${bare(STARS)}</i></div><div class="nf" aria-hidden="true">${SHOTS.map(([, , , hue]) => `<u><s data-x="nrise">${bare(ROCKET)}</s><b data-x="nboom">${bare(BOOMS[hue]!)}</b></u>`).join("")}</div><div class="nx" aria-hidden="true"><em>${bare(CITY)}</em></div>`,
  css: `:root{color-scheme:dark;--bg:#14113C;--card:#1E1A4D;--soft:#2A2468;--line:#564CA0;--text:#FFFFFF;--dim:#DAD5F2;--main:#5A4FC0;--link:#FFE08A;--red:#FFB4AE}
html{background:#14113C}body{background:linear-gradient(#0B0F36,#2A2468 62%,#7A4480) fixed;min-height:100vh}
main{position:relative;z-index:1;padding-bottom:190px}main.wide{padding-bottom:28px}
.btn:not(.plain):not(.line):not(.apple):not(.google){box-shadow:0 0 0 3px #ffffff2e}
.nx,.nf{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.nx svg,.nf svg{display:block;overflow:visible}
.nx:first-child:before{content:"";position:absolute;left:0;right:0;top:0;height:${GLITTER.h}px;background:url("${GLITTER.src}") 0 0/${GLITTER.w}px ${GLITTER.h}px repeat-x}
.nx>*{position:absolute;display:block;font-style:normal;left:0;right:0}.nx>i{top:0;height:90px}.nx>em{bottom:0;height:176px}
.nf>u{position:absolute;bottom:0;width:0;text-decoration:none}.nf>u>*{position:absolute;display:block;text-decoration:none}.nf>u>s{top:0;bottom:0;left:-2px;width:4px}.nf>u>s>svg{width:4px;height:40px}
${NYE_MOVES}${shots}`,
} as const;
