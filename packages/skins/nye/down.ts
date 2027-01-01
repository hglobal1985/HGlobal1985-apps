import { GLITTER } from "./paint.ts";
import { BOOMS, NIGHT, SPARK, TILE_CITY } from "./pics.ts";
import { picUrl } from "./trims.ts";

/** 升級中、沒有網路的整頁（apps/learn/src/shell/down.ts）：放著煙火的晚上，遠遠的城市。s＝要不要穿的條件。 */
export const down = (s: string): string => `${s} body{background:${picUrl(TILE_CITY)} 50% 100%/600px 92px repeat-x,${NIGHT};color:#fff;overflow:hidden}${s} p{color:#E4E0F7}${s} button{background:#FFC94D;color:#1E1A4D}
${s} body:before,${s} body:after{content:"";position:fixed;pointer-events:none;left:0;right:0;top:0;height:11px;background:url("${GLITTER.src}") 0 0/${GLITTER.w}px ${GLITTER.h}px repeat-x}${s} body:after{height:52%;background:${picUrl(BOOMS[1])} 8% 40%/130px 130px no-repeat,${picUrl(BOOMS[0])} 92% 12%/150px 150px no-repeat}
${s} body>*{position:relative;z-index:1}${s} h1:before{content:"";position:absolute;left:-22px;top:-14px;width:24px;height:24px;background:${picUrl(SPARK.replace("currentColor", "#FFD66B"))} 0 0/100% 100% no-repeat}
@media(prefers-reduced-motion:no-preference){${s} body:after{animation:ndn 3.6s ease-in-out infinite}@keyframes ndn{0%{transform:scale(.7);opacity:0}22%{transform:none;opacity:1}62%{opacity:.9}100%{transform:translateY(14px) scale(1.04);opacity:0}}}`;
