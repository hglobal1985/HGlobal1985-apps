/**
 * 「賀新年」在伺服器先畫的那一層：短影音舞台、其他頁的外框、先畫的首頁、訪客推薦加入會員頁（佈景第⑰⑳㉙樣）。
 * App 裡的長相在 app/，兩邊要一樣，換手時才不會跳。一般的顏色（主選單、底色、框線、主色…）由 ../vars.ts 換，這裡只放這一款專屬的圖和背景。
 */
import { sceneCss } from "../../kit/src/theme/cover-art.ts";
import type { StageSkin } from "../stage.ts";
import { MINI_LAMP } from "./bits.ts";
import { FRET, LAMPS } from "./paint.ts";
import { LAMP, LOW_ROOFS, NIGHT } from "./pics.ts";
import { COVER, lion, SKY, sheepRow, WIDE } from "./scene.ts";
import { COVER_STREET, coverArt, picUrl as pic } from "./trims.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): string => `url("${x.src}") ${at}/${x.w}px ${x.h}px repeat-x`;
/** 沒有封面時的那張：圖另外存成檔案，才不會每一頁都多送一大段。 */
const cover = (dark: boolean): string => sceneCss(coverArt(dark)).replace(/url\("data:.*?"\)/, `url(__COVER${dark ? "D" : "L"}__)`);
/** 推薦加入會員頁：三隻小羊和舞獅排成一排（320×150，貼著地面）。 */
const PARTY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 150">${sheepRow([[58, 112, 0.74], [132, 106, 0.74], [206, 112, 0.74]], lion(302, 84, 0.72))}</svg>`;
const LINE = ["#F5C04A", "#F08CA4", "#FF8A5A", "#FFE3A0"];
export const STAGE: StageSkin = {
  files: { COVERL: COVER_STREET(false), COVERD: COVER_STREET(true), STREET: COVER, ROOFS: LOW_ROOFS, PARTY },
  css: `
[data-skin=cny]:not(.s) .nv{background:${strip(FRET)},var(--g)}
[data-skin=cny] .nv u{background:#fff;color:#B5231C}
[data-skin=cny] .nv i{display:block;position:absolute;top:calc(-3px*var(--np,1));left:calc(2px + (var(--np,1) - 1)*8px);width:calc(15px*var(--np,1));height:calc(22px*var(--np,1));background:${pic(MINI_LAMP)} 0 0/100% 100% no-repeat}
.s[data-skin=cny] .nv i{top:calc(-8px*var(--np,1));left:calc(-5px*var(--np,1))}
.s[data-skin=cny] .nv{--ink:#fff;--ac:#fff;border-right:0;background:${strip(FRET, "0 env(safe-area-inset-top,0px)")},var(--g)}
[data-skin=cny] .cd,[data-skin=cny] .kc,[data-skin=cny] .cr>a{border-radius:20px}
[data-skin=cny] .tc{--ta:${cover(false)}}.d[data-skin=cny] .tc{--ta:${cover(true)}}
[data-skin=cny] .pg.gd{background:url(__ROOFS__) 50% 100%/1800px 90px repeat-x,${NIGHT}}[data-skin=cny] .pg.gd>div{position:relative;z-index:1}[data-skin=cny] .pg.gd a{border-radius:18px;background:#4A0F14}
${LINE.map((c, i) => `[data-skin=cny] .pg.gd a:nth-child(4n${i < 3 ? `+${i + 1}` : ""}){box-shadow:0 0 0 2px ${c}}`).join("")}
[data-skin=cny] .pg.gd a>div{position:relative}[data-skin=cny] .pg.gd a>div:after{content:"";position:absolute;left:0;right:0;top:0;height:20px;background:${strip(LAMPS)}}
[data-skin=cny] .pg.gd:before{content:"";position:absolute;pointer-events:none;left:0;right:0;top:0;height:120px;opacity:.9;background:${pic(LAMP(0))} 12px 0/44px 66px no-repeat,${pic(LAMP(1))} calc(100% - 12px) 0/44px 66px no-repeat}
[data-skin=cny] .nt{--pc:#FFC94D;position:relative;overflow:hidden;background:${NIGHT};color:#fff}[data-skin=cny] .nt>*{position:relative}[data-skin=cny] .nt .m{color:#fff}
[data-skin=cny] .nt:before{content:"";position:absolute;inset:0;background:${pic(LAMP(0))} 8px -6px/26px 39px no-repeat,${pic(LAMP(2))} calc(100% - 8px) -11px/26px 39px no-repeat}[data-skin=cny] .nt:after{content:"";position:absolute;left:0;right:0;bottom:0;height:46px;opacity:.8;background:url(__ROOFS__) 50% 0/920px 46px repeat-x}[data-skin=cny] .nt>*{z-index:1}
[data-skin=cny] .ch{display:block;position:relative;box-sizing:border-box;height:196px;border:1px solid var(--ln);border-radius:20px;background:url(__STREET__) 50% 100%/${WIDE}px 196px no-repeat,${SKY}}
[data-skin=cny] .ch:after{content:"恭喜發財";position:absolute;top:6px;left:calc(8px*var(--sp,1));padding:1px calc(10px*var(--sp,1));border-radius:14px;background:#2A071EB3;font-weight:700;font-size:calc(16px*var(--tx,1));line-height:calc(24px*var(--tx,1));color:#FFE7B5}
[data-skin=cny] .pm{background:linear-gradient(#2A071E,#6A1222 40%,#B3352A 82%);color:#fff}
[data-skin=cny] .pm u{display:none}[data-skin=cny] .pm .cl{display:none}
[data-skin=cny] .pm .hl path{fill:#8E2620}[data-skin=cny] .pm .hl path+path{fill:#4A0F14}
[data-skin=cny] .pm:before{content:"";position:absolute;left:0;right:0;bottom:calc(var(--hh) - 30*var(--s));height:calc(150*var(--s));background:url(__PARTY__) 50% 100%/calc(390*var(--s)) calc(150*var(--s)) no-repeat,url(__ROOFS__) 50% 20%/calc(1800*var(--s)) calc(90*var(--s)) repeat-x}
[data-skin=cny] .pm:after{content:"";position:absolute;pointer-events:none;left:0;right:0;top:0;height:calc(120*var(--s));transform-origin:50% 0;background:${pic(LAMP(0))} calc(14*var(--s)) 0/calc(56*var(--s)) calc(84*var(--s)) no-repeat,${pic(LAMP(1))} calc(100% - 14*var(--s)) 0/calc(56*var(--s)) calc(84*var(--s)) no-repeat}
[data-skin=cny] .tr2 b{box-shadow:inset calc(-5*var(--s)) calc(-6*var(--s)) calc(12*var(--s)) #0003}
[data-skin=cny] .pm h2,[data-skin=cny] .go2{z-index:2}[data-skin=cny] .go2 button{background:#FFC94D;color:#4A1A10}[data-skin=cny] .go2 small{color:#fff}
[data-skin=cny] .sg.lt .tb{color:#fff}[data-skin=cny] .sg.lt .tb .on:after{background:#fff}
[data-skin=cny] .hd i{display:block;position:absolute;left:-7px;top:-9px;width:14px;height:21px;background:${pic(MINI_LAMP)} 0 0/100% 100% no-repeat}
@media(prefers-reduced-motion:no-preference){[data-skin=cny] .pm.cu:before{animation:cpm 1.5s ease-in-out infinite}@keyframes cpm{0%,100%{transform:none}50%{transform:translateY(-5px)}}}
`,
};
