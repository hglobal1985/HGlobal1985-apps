/** 風景款的「升級中」「沒有網路」整頁（佈景第㉒樣）：那一頁早就存在手機裡、沒有網路也要看得到，所以不用圖檔，只有漸層的天空和幾個小東西。s＝要不要穿的條件。 */
import { inCss, type Scenic } from "./spec.ts";

export function scenicDown(x: Scenic): (s: string) => string {
  const spots = [["8% 14%", 40], ["88% 10%", 54], ["78% 46%", 30], ["12% 72%", 52], ["90% 84%", 44], ["46% 92%", 30]] as const;
  const layer = spots.map(([at, size], i) => `${inCss(x.bits[i % x.bits.length]!)} ${at}/${size}px ${size}px no-repeat`).join(",");
  return (s) => `${s} body{background:${x.deep};color:#fff;overflow:hidden}${s} p{color:#ffffffe6}${s} button{background:#fff;color:#222}
${s} body:before{content:"";position:fixed;pointer-events:none;left:0;right:0;top:0;height:${x.lace.h}px;background:url("${x.lace.src}") 0 0/${x.lace.w}px ${x.lace.h}px repeat-x}${s} body:after{content:"";position:fixed;pointer-events:none;inset:0;background:${layer}}${s} body>*{position:relative;z-index:1}
@media(prefers-reduced-motion:no-preference){${s} body:after{animation:vdn 7s ease-in-out infinite alternate}@keyframes vdn{0%{transform:translateY(-8px) rotate(-.6deg);opacity:.75}100%{transform:translateY(10px) rotate(.6deg);opacity:1}}}`;
}
