import { LIGHTS } from "./paint.ts";
import { HAT } from "./pics.ts";
import { XMAS_HILLS, XMAS_NIGHT } from "./sky.ts";
import { picUrl, snowy } from "./trims.ts";

/** 升級中、沒有網路的整頁（apps/learn/src/shell/down.ts）：下雪的晚上，小樹苗戴著聖誕帽。s＝要不要穿的條件。 */
export const down = (s: string): string => `${s} body{background:${picUrl(XMAS_HILLS)} 0 100%/100% 88px no-repeat,${XMAS_NIGHT};color:#fff;overflow:hidden}${s} p{color:#D5E3EE}${s} button{background:#C8303B;color:#fff}
${s} body:before,${s} body:after{content:"";position:fixed;pointer-events:none;left:0;right:0;top:-180px;bottom:0;background:url("${LIGHTS.src}") 0 180px/${LIGHTS.w}px ${LIGHTS.h}px repeat-x}${s} body:after{background:${snowy(8, 3, 1.6)}}
${s} body>*{position:relative;z-index:1}${s} h1:before{content:"";position:absolute;left:-34px;top:-20px;width:46px;height:37px;background:${picUrl(HAT)} 0 0/100% 100% no-repeat;transform:rotate(-14deg)}
@media(prefers-reduced-motion:no-preference){${s} body:after{animation:xdn 8s linear infinite}@keyframes xdn{to{transform:translateY(180px)}}${s} h1:before{animation:xhw 2.6s ease-in-out infinite alternate}@keyframes xhw{from{transform:rotate(-19deg)}to{transform:rotate(-8deg)}}}`;
