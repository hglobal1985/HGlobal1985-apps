import { MINI_LAMP } from "./bits.ts";
import { FRET } from "./paint.ts";
import { TILE_ROOFS } from "./tile.ts";
import { picUrl } from "./url.ts";

/** 升級中、沒有網路的整頁（apps/learn/src/shell/down.ts）：掛著燈籠的年夜，遠遠的一排屋頂。s＝要不要穿的條件。 */
export const down = (s: string): string => `${s} body{background:${picUrl(TILE_ROOFS)} 50% 100%/480px 80px repeat-x,linear-gradient(#2A071E,#5E0F22 52%,#A8302A);color:#fff;overflow:hidden}${s} p{color:#F6DCCF}${s} button{background:#FFC94D;color:#4A1A10}
${s} body:before,${s} body:after{content:"";position:fixed;pointer-events:none;left:0;right:0;top:0;height:11px;background:url("${FRET.src}") 0 0/${FRET.w}px ${FRET.h}px repeat-x}${s} body:after{top:6px;height:96px;transform-origin:50% 0;background:${picUrl(MINI_LAMP)} 9% 0/48px 70px no-repeat,${picUrl(MINI_LAMP)} 91% 0/60px 87px no-repeat}
${s} body>*{position:relative;z-index:1}
@media(prefers-reduced-motion:no-preference){${s} body:after{animation:cdn 4.2s ease-in-out infinite}@keyframes cdn{0%,100%{transform:rotate(-1.200deg)}50%{transform:rotate(1.200deg)}}}`;
