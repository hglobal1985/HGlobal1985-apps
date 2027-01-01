/**
 * 「賀新年」的登入頁（佈景第⑱樣）：會員中心自己的網頁（第三方帳號登入、第一次填資料、請再試一次），像用寰宇帳號登入繁星回聲就是走這幾頁。
 * 那邊不准在標籤裡直接寫樣式，所以全部寫在 css，圖裡面的 style 拿掉。三家登入按鈕的顏色和標誌照各家規定，不動。
 */
import { PETAL } from "./bits.ts";
import { luck } from "./luck.ts";
import { CNY_MOVES } from "./moves.ts";
import { FRET } from "./paint.ts";
import { LAMP } from "./pics.ts";
import { lion, sheepRow, street } from "./scene.ts";

const bare = (svg: string): string => svg.replace(/ style="[^"]*"/g, "");
/** 最下面那一條：年街、三隻小羊、舞獅。 */
const PARTY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-405 0 1200 190" preserveAspectRatio="xMidYMax slice">${street(-405, 795, 96, 190)}${sheepRow([[62, 136, 0.68], [132, 130, 0.68], [202, 136, 0.68]], lion(304, 128, 0.62))}</svg>`;
/** 花瓣：左（百分比）、幾秒一輪、晚幾秒。 */
const FALL = Array.from({ length: 12 }, (_, i) => [Math.round(((i * 0.618) % 1) * 100), 12 + Math.round(luck(i, 78.233) * 9), -Math.round(luck(i, 39.425) * 18)] as const);

export const DOOR = {
  html: `<div class="cx" aria-hidden="true"><em>${PARTY}</em><i data-x="csway">${bare(LAMP(0))}</i><i data-x="csway">${bare(LAMP(1))}</i></div><div class="cf" aria-hidden="true">${FALL.map((_, i) => `<b data-x="cfall${i % 3}">${bare(PETAL)}</b>`).join("")}</div>`,
  css: `:root{color-scheme:dark;--bg:#2A0A14;--card:#4A1218;--soft:#5E1A1E;--line:#8E4438;--text:#FFFFFF;--dim:#F3D5C6;--main:#CF3D2E;--link:#FFE08A;--red:#FFC2B8}
html{background:#2A0A14}body{background:linear-gradient(#2A071E,#5E0F22 58%,#A8302A) fixed;min-height:100vh}
main{position:relative;z-index:1;padding-bottom:200px}main.wide{padding-bottom:28px}
.btn:not(.plain):not(.line):not(.apple):not(.google){box-shadow:0 0 0 3px #ffffff2e}
.cx,.cf{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.cx svg,.cf svg{display:block;width:100%;height:100%;overflow:visible}
.cx:before{content:"";position:absolute;left:0;right:0;top:0;height:${FRET.h}px;background:url("${FRET.src}") 0 0/${FRET.w}px ${FRET.h}px repeat-x}
.cx>*{position:absolute;display:block;font-style:normal}.cx>em{left:0;right:0;bottom:0;height:190px}.cx>i{top:8px;left:10px;width:40px;height:60px}.cx>i+i{left:auto;right:10px;animation-delay:-1.7s}
.cf>b{position:absolute;top:0;width:12px;height:12px;color:#F08CA4;font-weight:400}.cf>b:nth-child(3n){color:#F7C0CC;width:9px;height:9px}
${CNY_MOVES}${FALL.map(([x, secs, late], i) => `.cf>:nth-child(${i + 1}){left:${x}%;animation-duration:${secs}s;animation-delay:${late}s}`).join("")}`,
} as const;
