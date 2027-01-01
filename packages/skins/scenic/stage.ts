/**
 * 風景款在伺服器先畫的那一層：短影音舞台的外框、先畫的首頁、四格、標題卡、訪客推薦加入會員頁（佈景第⑰⑳㉙樣）。
 * App 裡的長相在 app/，兩邊要一樣，換手時才不會跳。顏色（主選單、底色、主色…）由 ../vars.ts 換。
 */
import type { SkinColors } from "../palette.ts";
import type { StageSkin } from "../stage.ts";
import { type Actor, art, HOME_H, inCss, MID, type Scenic, type Tile } from "./spec.ts";

const strip = (x: Tile, at = "0 0"): string => `url("${x.src}") ${at}/${x.w}px ${x.h}px repeat-x`;
/** 會動的東西先停在自己的位置（首頁那張圖 0～196，設計圖上面多 1）。 */
const held = (x: Scenic, { name, box: [l, t, w, h] }: Actor): string => `url(${art(x, `act-${name}`)}) calc(50% + ${l + w / 2 - MID}px) ${t + 1}px/${w}px ${h}px no-repeat`;
export function scenicStage(x: Scenic, c: SkinColors): StageSkin {
  const me = `[data-skin=${x.id}]`;
  const pin = inCss(x.pin);
  const shade = "linear-gradient(rgba(0,0,0,.18),rgba(0,0,0,.34))";
  const cover = (k: string): string => `${shade},url(${art(x, `cover-${k}`)}) 50% 50%/cover no-repeat`;
  const actors = (x.actors ?? []).filter((a) => a.name && a.move !== "vdive" && a.move !== "vshoot").map((a) => `${held(x, a)},`).join("");
  return {
    files: {},
    css: `
${me}:not(.s) .nv{background:${strip(x.lace)},var(--g)}
${me} .nv u{background:#fff;color:#B3261E}
${me} .nv i{display:block;position:absolute;top:calc(-3px*var(--np,1));left:calc(1px + (var(--np,1) - 1)*8px);width:calc(20px*var(--np,1));height:calc(20px*var(--np,1));background:${pin} 0 0/100% 100% no-repeat}
.s${me} .nv i{top:calc(-7px*var(--np,1));left:calc(-6px*var(--np,1))}
.s${me} .nv{--ink:#fff;--ac:#fff;border-right:0;background:${strip(x.lace, "0 env(safe-area-inset-top,0px)")},var(--g)}
${me} .cd,${me} .kc,${me} .cr>a{border-radius:20px}
${me} .tc{--ta:${cover("l")}}.d${me} .tc{--ta:${cover("d")}}
${me} .pg.gd{background:${x.deep}}${me} .pg.gd>div{position:relative;z-index:1}${me} .pg.gd a{border-radius:18px;background:#00000038;box-shadow:0 0 0 2px #ffffff66}
${me} .pg.gd a>div{position:relative}${me} .pg.gd a>div:after{content:"";position:absolute;left:0;right:0;top:0;height:${x.hang.h}px;background:${strip(x.hang)}}
${me} .pg.gd:before{content:"";position:absolute;pointer-events:none;inset:0;opacity:.5;background:${[["8% 12%", 46], ["90% 20%", 60], ["22% 88%", 54], ["82% 78%", 40]].map(([at, s], i) => `${inCss(x.bits[i % x.bits.length]!)} ${at}/${s}px ${s}px no-repeat`).join(",")}}
svg.xt.xt{display:none}${me} svg.xt.xt{display:block}${me} .tr>svg:first-child:not(:last-child),${me} .tg>svg:first-child:not(:last-child){display:none}
${me} .nt{--pc:${x.bar};background:url(${art(x, "plot")}) 50% 100%/cover no-repeat}
${x.nightPlot ? me : `.d${me}`} .nt{${x.nightPlot ? "" : `background:${x.deep};`}color:#fff}${x.nightPlot ? me : `.d${me}`} .nt .m{color:#fff}
${me} .ch{display:block;position:relative;box-sizing:border-box;overflow:hidden;height:${HOME_H}px;border:1px solid var(--ln);border-radius:20px;background:${actors}url(${art(x, "home")}) 50% 100%/cover no-repeat}
@media(min-width:472px){${me} .ch{background:${actors}url(${art(x, "home-wide")}) 50% 100%/cover no-repeat}}
${me} .ch:after{content:"${x.title}";position:absolute;top:9px;left:10px;padding:2px calc(10px*var(--sp,1));border-radius:10px;background:${x.tag[0]};font-weight:700;font-size:calc(16px*var(--tx,1));line-height:calc(24px*var(--tx,1));color:${x.tag[1]}}
${me} .pm{background:${x.deep};color:#fff}
${me} .pm u,${me} .pm .cl,${me} .pm .hl{display:none}
${me} .pm:before{content:"";position:absolute;inset:0;background:linear-gradient(#0000,#0000 40%,#0006 78%,#000a),url(${art(x, "gate")}) 50% 0/cover no-repeat}
@media(min-aspect-ratio:1/1){${me} .pm:before{background:linear-gradient(#0000,#0000 40%,#0006 78%,#000a),url(${art(x, "gate-wide")}) 50% 50%/cover no-repeat}}
${me} .tr2 b{box-shadow:inset calc(-5*var(--s)) calc(-6*var(--s)) calc(12*var(--s)) #0003}
${me} .pm h2,${me} .go2{z-index:2}${me} .pm h2{text-shadow:0 1px 3px #000a,0 0 12px #0008}${me} .go2 button{background:#fff;color:${c.plain.main}}${me} .go2 small{color:#fff;text-shadow:0 1px 3px #000a}
${me} .sg.lt .tb{color:#fff}${me} .sg.lt .tb .on:after{background:#fff}
${me} .hd i{display:block;position:absolute;left:-8px;top:-8px;width:20px;height:20px;background:${inCss(x.badge)} 0 0/100% 100% no-repeat}
`,
  };
}
