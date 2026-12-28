/**
 * 「雪夜耶誕」在伺服器先畫的那一層：短影音舞台、其他頁的外框、先畫的首頁、訪客推薦加入會員頁（佈景第⑰⑳㉙樣）。
 * App 裡的長相在 app/，兩邊要一樣，換手時才不會跳。一般的顏色（主選單、底色、框線、主色…）由 ../vars.ts 換，這裡只放耶誕專屬的圖和背景。
 */
import type { StageSkin } from "../stage.ts";
import { CANDY_EDGE, LIGHTS, SNOW, SNOW_DARK } from "./paint.ts";
import { XMAS_HAT_ON } from "./moves.ts";
import { HAT, SLEIGH, TOWN } from "./pics.ts";
import { coverArt, picUrl as pic, snowy } from "./trims.ts";
import { XMAS_HILLS, XMAS_MOON, XMAS_NIGHT, XMAS_STARS } from "./sky.ts";
import { treeXmasSvg } from "./tree.ts";

const strip = (x: { w: number; h: number; src: string }, at = "0 0"): string => `url("${x.src}") ${at}/${x.w}px ${x.h}px repeat-x`;
const art = (dark: boolean): string => {
  const a = coverArt(dark);
  const [src, size, at, how] = [a.backgroundImage.split(/,(?=url)/), a.backgroundSize.split(","), a.backgroundPosition.split(","), a.backgroundRepeat.split(",")];
  return src.map((x, i) => `${x} ${at[i]}/${size[i]} ${how[i]}`).join(",");
};

export const STAGE: StageSkin = {
  files: { XTREE: treeXmasSvg(), SLEIGH, TOWN: TOWN(false), TOWNDARK: TOWN(true) },
  css: `
[data-skin=xmas]:not(.s) .nv{background:${strip(SNOW)},var(--g)}.d[data-skin=xmas]:not(.s) .nv{background:${strip(SNOW_DARK)},var(--g)}
[data-skin=xmas] .nv u{background:#fff;color:#A31D28}
[data-skin=xmas] .nv i{display:block;position:absolute;top:calc(-4px*var(--np,1));left:calc(1px + (var(--np,1) - 1)*8px);width:calc(27px*var(--np,1));height:calc(22px*var(--np,1));background:${pic(HAT)} 0 0/100% 100% no-repeat;transform:rotate(-16deg);transform-origin:50% 100%}
.s[data-skin=xmas] .nv i{top:calc(-7px*var(--np,1));left:calc(-4px*var(--np,1))}
.s[data-skin=xmas] .nv{--ink:#fff;--ac:#fff;border-right:0;background:${strip(SNOW, "0 env(safe-area-inset-top,0px)")},${CANDY_EDGE} 100% 0/5px 100% no-repeat,var(--g)}.s.d[data-skin=xmas] .nv{--ink:#fff;--ac:#fff;background:${strip(SNOW_DARK, "0 env(safe-area-inset-top,0px)")},${CANDY_EDGE} 100% 0/5px 100% no-repeat,var(--g)}
${XMAS_HAT_ON}
[data-skin=xmas] .cd,[data-skin=xmas] .kc,[data-skin=xmas] .cr>a{border-radius:20px}
[data-skin=xmas] .tc:before{content:"";position:absolute;inset:0;z-index:-1;background:${art(false)}}.d[data-skin=xmas] .tc:before{background:${art(true)}}[data-skin=xmas] .tc{z-index:0}
[data-skin=xmas] .pg.gd{background:linear-gradient(#0B1B30,#1B4059 60%,#3A6E92)}[data-skin=xmas] .pg.gd>div{position:relative;z-index:1}[data-skin=xmas] .pg.gd a{border-radius:18px;background:#17324A;box-shadow:0 0 0 2px #ffffff2b}
[data-skin=xmas] .pg.gd a>div{position:relative}[data-skin=xmas] .pg.gd a>div:after{content:"";position:absolute;left:0;right:0;top:0;height:9px;background:${strip(SNOW)}}
[data-skin=xmas] .pg.gd a:nth-child(4n+1){box-shadow:0 0 0 2px #C8303B}[data-skin=xmas] .pg.gd a:nth-child(4n+2){box-shadow:0 0 0 2px #2F8A5B}[data-skin=xmas] .pg.gd a:nth-child(4n+3){box-shadow:0 0 0 2px #F5C842}[data-skin=xmas] .pg.gd a:nth-child(4n){box-shadow:0 0 0 2px #4A90C2}
[data-skin=xmas] .pg.gd:before,[data-skin=xmas] .pg.gd:after{content:"";position:absolute;pointer-events:none;left:0;right:0}[data-skin=xmas] .pg.gd:before{top:-180px;bottom:0;background:${snowy(9, 3, 1.6)}}
[data-skin=xmas] .pg.gd:after{bottom:0;height:60px;background:${pic(XMAS_HILLS)} 0 100%/100% 100% no-repeat}
svg.xt.xt{display:none}[data-skin=xmas] svg.xt.xt{display:block}[data-skin=xmas] .tr>svg:first-child:not(:last-child),[data-skin=xmas] .tg>svg:first-child:not(:last-child){display:none}
[data-skin=xmas] .nt{--pc:#F5C842;position:relative;overflow:hidden;background:${XMAS_NIGHT};color:#fff}[data-skin=xmas] .nt>*{position:relative}[data-skin=xmas] .nt .m{color:#fff}
[data-skin=xmas] .nt:before{content:"";position:absolute;inset:0;background:${strip(LIGHTS)},${pic(XMAS_MOON)} 8px 12px/36px 36px no-repeat,${pic(XMAS_STARS)} 0 0/100% 90px no-repeat,${pic(XMAS_HILLS)} 0 100%/100% 40px no-repeat}
[data-skin=xmas] .ch{display:block;position:relative;box-sizing:border-box;height:196px;border:1px solid var(--ln);border-radius:20px;background:${strip(LIGHTS)},url(__TOWN__) 0 100%/100% 160px no-repeat,linear-gradient(#D9EAF7,#F6FAFD)}.d[data-skin=xmas] .ch{background:${strip(LIGHTS)},url(__TOWNDARK__) 0 100%/100% 160px no-repeat,linear-gradient(#10273F,#1B4059)}
[data-skin=xmas] .ch:after{content:"耶誕快樂";position:absolute;top:calc(${LIGHTS.h}px + 4px);left:calc(14px*var(--sp,1));font-weight:700;font-size:calc(16px*var(--tx,1));line-height:calc(24px*var(--tx,1));color:#A31D28}.d[data-skin=xmas] .ch:after{color:#F5C842}
[data-skin=xmas] .pm{background:linear-gradient(#10273F,#1B4059 46%,#3A6E92);color:#fff}
[data-skin=xmas] .pm u{background:#FFEDB5;box-shadow:0 0 0 calc(18*var(--s)) #FFEDB524}[data-skin=xmas] .pm .cl{display:none}
[data-skin=xmas] .pm .hl path{fill:#7FA9C4}[data-skin=xmas] .pm .hl path+path{fill:#F4F9FD}
[data-skin=xmas] .tr2{background-image:url(__XTREE__)}
[data-skin=xmas] .tr2 b{box-shadow:inset calc(-5*var(--s)) calc(-6*var(--s)) calc(12*var(--s)) #0003}
[data-skin=xmas] .pm h2,[data-skin=xmas] .go2{z-index:2}[data-skin=xmas] .go2 button{background:#C8303B}[data-skin=xmas] .go2 small{color:#1B4059}
[data-skin=xmas] .sg.lt .tb{color:#fff}[data-skin=xmas] .sg.lt .tb .on:after{background:#fff}
[data-skin=xmas] .hd:after{content:"";position:absolute;z-index:-1;left:0;right:0;top:100%;height:9px;background:${strip(SNOW)}}.d[data-skin=xmas] .hd:after{background:${strip(SNOW_DARK)}}.w[data-skin=xmas] .hd:after{display:none}
[data-skin=xmas] .hd i{display:block;position:absolute;left:-8px;top:-7px;width:27px;height:22px;background:${pic(HAT)} 0 0/100% 100% no-repeat;transform:rotate(-16deg)}
[data-skin=xmas] .pm:before,[data-skin=xmas] .pm:after{content:"";position:absolute;z-index:1;pointer-events:none;left:0;right:0;top:-180px;bottom:0;background:${snowy(9, 3, 1.6)}}
[data-skin=xmas] .pm:after{background-image:${snowy(6, 8, 2.6)};background-position:70px 30px}
[data-skin=xmas] .pm h2:before{content:"";position:absolute;left:0;top:-62px;width:128px;height:38px;background:url(__SLEIGH__) 0 0/100% 100% no-repeat;transform:translateX(-140px)}
@media(prefers-reduced-motion:no-preference){[data-skin=xmas] .pm.cu:before,[data-skin=xmas] .pg.gd.cu:before{animation:xfl 9s linear infinite}[data-skin=xmas] .pm.cu:after{animation:xfl 5.5s linear infinite}@keyframes xfl{to{transform:translateY(180px)}}
[data-skin=xmas] .pm.cu h2:before{animation:xsl 11s linear 1.2s infinite}@keyframes xsl{0%{transform:translate(-140px,26px) rotate(-6deg)}30%{transform:translate(38vw,0) rotate(-1deg)}60%,100%{transform:translate(110vw,20px) rotate(5deg)}}}
`,
};
