/**
 * 「台北 101 煙火夜」在伺服器先畫的那一層：短影音舞台、其他頁的外框、先畫的首頁、訪客推薦加入會員頁（佈景第⑰⑳㉙樣）。
 * App 裡的長相在 app/，兩邊要一樣，換手時才不會跳。一般的顏色（主選單、底色、框線、主色…）由 ../vars.ts 換，這裡只放這一款專屬的圖和背景。
 */
import { sceneCss } from "../../kit/src/theme/cover-art.ts";
import type { StageSkin } from "../stage.ts";
import { GLITTER } from "./paint.ts";
import { BOOMS, CITY, LOW_CITY, NIGHT, SPARK, STARS } from "./pics.ts";
import { COVER_CITY, coverArt, picUrl as pic } from "./trims.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): string => `url("${x.src}") ${at}/${x.w}px ${x.h}px repeat-x`;
const spark = pic(SPARK.replace("currentColor", "#FFF3C9"));
/** 沒有封面時的那張：圖另外存成檔案，才不會每一頁都多送一大段。 */
const cover = (dark: boolean): string => sceneCss(coverArt(dark)).replace(/url\("data:.*?"\)/, `url(__COVER${dark ? "D" : "L"}__)`);
const LINE = ["#FFC94D", "#F0719B", "#56C4E0", "#8B78E6"];
export const STAGE: StageSkin = {
  files: { COVERL: COVER_CITY(false), COVERD: COVER_CITY(true), CITY, LOWCITY: LOW_CITY, BOOMA: BOOMS[0], BOOMB: BOOMS[1], BOOMC: BOOMS[2] },
  css: `
[data-skin=nye]:not(.s) .nv{background:${strip(GLITTER)},var(--g)}
[data-skin=nye] .nv u{background:#fff;color:#B3261E}
[data-skin=nye] .nv i{display:block;position:absolute;top:calc(-3px*var(--np,1));left:calc(1px + (var(--np,1) - 1)*8px);width:calc(20px*var(--np,1));height:calc(20px*var(--np,1));background:${spark} 0 0/100% 100% no-repeat}
.s[data-skin=nye] .nv i{top:calc(-7px*var(--np,1));left:calc(-6px*var(--np,1))}
.s[data-skin=nye] .nv{--ink:#fff;--ac:#fff;border-right:0;background:${strip(GLITTER, "0 env(safe-area-inset-top,0px)")},var(--g)}
[data-skin=nye] .cd,[data-skin=nye] .kc,[data-skin=nye] .cr>a{border-radius:20px}
[data-skin=nye] .tc{--ta:${cover(false)}}.d[data-skin=nye] .tc{--ta:${cover(true)}}
[data-skin=nye] .pg.gd{background:url(__LOWCITY__) 0 100%/100% 90px no-repeat,${NIGHT}}[data-skin=nye] .pg.gd>div{position:relative;z-index:1}[data-skin=nye] .pg.gd a{border-radius:18px;background:#1E1A4D}
${LINE.map((c, i) => `[data-skin=nye] .pg.gd a:nth-child(4n${i < 3 ? `+${i + 1}` : ""}){box-shadow:0 0 0 2px ${c}}`).join("")}
[data-skin=nye] .pg.gd a>div{position:relative}[data-skin=nye] .pg.gd a>div:after{content:"";position:absolute;left:0;right:0;top:0;height:11px;background:${strip(GLITTER)}}
[data-skin=nye] .pg.gd:before{content:"";position:absolute;pointer-events:none;left:0;right:0;top:0;height:60%;opacity:.55;background:url(__BOOMB__) 12% 16%/150px 150px no-repeat,url(__BOOMA__) 92% 38%/190px 190px no-repeat,url(__BOOMC__) 50% 100%/120px 120px no-repeat}
[data-skin=nye] .nt{--pc:#FFC94D;position:relative;overflow:hidden;background:${NIGHT};color:#fff}[data-skin=nye] .nt>*{position:relative}[data-skin=nye] .nt .m{color:#fff}
[data-skin=nye] .nt:before{content:"";position:absolute;inset:0;background:${pic(STARS)} 0 0/100% 90px no-repeat}[data-skin=nye] .nt:after{content:"";position:absolute;left:0;right:0;bottom:0;height:46px;opacity:.75;background:url(__LOWCITY__) 0 0/100% 100% no-repeat}[data-skin=nye] .nt>*{z-index:1}
[data-skin=nye] .ch{display:block;position:relative;box-sizing:border-box;height:196px;border:1px solid var(--ln);border-radius:20px;background:url(__CITY__) 0 100%/100% 100% no-repeat,${pic(STARS)} 0 0/100% 90px no-repeat,${NIGHT}}
[data-skin=nye] .ch:after{content:"新年快樂";position:absolute;top:8px;left:calc(14px*var(--sp,1));font-weight:700;font-size:calc(16px*var(--tx,1));line-height:calc(24px*var(--tx,1));color:#FFE7B5}
[data-skin=nye] .pm{background:linear-gradient(#0B0F36,#2A2468 46%,#8A4A80 82%);color:#fff}
[data-skin=nye] .pm u{display:none}[data-skin=nye] .pm .cl{display:none}
[data-skin=nye] .pm .hl path{fill:#3B2B6B}[data-skin=nye] .pm .hl path+path{fill:#1A1445}
[data-skin=nye] .pm:before{content:"";position:absolute;left:0;right:0;bottom:calc(var(--hh) - 64*var(--s));height:calc(330*var(--s));background:url(__CITY__) 0 100%/100% 100% no-repeat}
[data-skin=nye] .pm:after{content:"";position:absolute;pointer-events:none;left:0;right:0;top:calc(var(--st) + 60px);height:calc(250*var(--s));background:url(__BOOMB__) 6% 20%/calc(118*var(--s)) calc(118*var(--s)) no-repeat,url(__BOOMA__) 96% 0/calc(140*var(--s)) calc(140*var(--s)) no-repeat,url(__BOOMC__) 78% 100%/calc(92*var(--s)) calc(92*var(--s)) no-repeat;opacity:.9}
[data-skin=nye] .tr2 b{box-shadow:inset calc(-5*var(--s)) calc(-6*var(--s)) calc(12*var(--s)) #0003}
[data-skin=nye] .pm h2,[data-skin=nye] .go2{z-index:2}[data-skin=nye] .go2 button{background:#FFC94D;color:#1E1A4D}[data-skin=nye] .go2 small{color:#fff}
[data-skin=nye] .sg.lt .tb{color:#fff}[data-skin=nye] .sg.lt .tb .on:after{background:#fff}
[data-skin=nye] .hd i{display:block;position:absolute;left:-7px;top:-7px;width:18px;height:18px;background:${pic(SPARK.replace("currentColor", "#E0A21B"))} 0 0/100% 100% no-repeat}
@media(prefers-reduced-motion:no-preference){[data-skin=nye] .pm.cu:after{animation:nfw 3.6s ease-in-out infinite}@keyframes nfw{0%{transform:scale(.72);opacity:0}22%{transform:none;opacity:1}62%{opacity:.9}100%{transform:translateY(12px) scale(1.03);opacity:0}}}
`,
};
