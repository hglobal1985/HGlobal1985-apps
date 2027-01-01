/**
 * 「賀新年」怎麼動：全部寫成樣式，交給瀏覽器動，不佔程式的時間。App（app/dress.web.ts）和伺服器送的小網頁（登入頁）共用。只用位移、旋轉、放大、透明度。
 * 名字都用 c 開頭：後台切換預覽時，別款的樣式還在，不會互相影響。
 */
import { WAVE } from "./scene.ts";

export const CNY_MOVES =
  // 舞龍：每一節做一樣的事、晚一點點開始，看起來就是波浪。--a＝起伏多高。
  `@keyframes c-wave{0%,100%{transform:translate3d(0,calc(var(--a,7px)*-1),0)}50%{transform:translate3d(0,var(--a,7px),0)}}[data-x=cwave]{animation:c-wave ${WAVE.secs}s ease-in-out infinite}` +
  "@keyframes c-nod{0%,100%{transform:translate3d(0,0,0) rotate(-3deg)}25%{transform:translate3d(0,-3px,0) rotate(0)}50%{transform:translate3d(0,0,0) rotate(4deg)}75%{transform:translate3d(0,-4px,0) rotate(1deg)}}[data-x=cnod]{transform-origin:50% 90%;animation:c-nod 2.4s ease-in-out infinite}" +
  "@keyframes c-step{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.975)}}[data-x=cstep]{transform-origin:50% 100%;animation:c-step 1.2s ease-in-out infinite}" +
  "@keyframes c-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}[data-x=csway]{transform-origin:50% 0;animation:c-sway 4.2s ease-in-out infinite}" +
  // 整個畫面：花瓣一邊轉一邊飄下來、天燈慢慢往上飄。
  ["34px", "-30px", "18px"].map((x, i) => `@keyframes c-fall${i}{0%{transform:translate3d(0,-6vh,0) rotate(0);opacity:0}8%{opacity:1}50%{transform:translate3d(${x},50vh,0) rotate(${i % 2 ? -170 : 190}deg)}88%{opacity:.9}100%{transform:translate3d(0,104vh,0) rotate(${i % 2 ? -340 : 380}deg);opacity:0}}[data-x=cfall${i}]{opacity:0;animation:c-fall${i} 16s linear infinite}`).join("") +
  "@keyframes c-rise{0%{transform:translate3d(0,104vh,0) rotate(-2deg);opacity:0}10%{opacity:1}35%{transform:translate3d(14px,66vh,0) rotate(2.500deg)}65%{transform:translate3d(-10px,32vh,0) rotate(-2deg)}88%{opacity:.9}100%{transform:translate3d(6px,-12vh,0) rotate(2deg);opacity:0}}[data-x=crise]{opacity:0;animation:c-rise 30s linear infinite}" +
  "@keyframes c-spin{to{transform:rotate(360deg)}}[data-x=cslow]{animation:c-spin 24s linear infinite}" +
  "@keyframes c-hop{0%,70%,100%{transform:none}77%,91%{transform:translateY(-4px) rotate(-3deg)}84%{transform:none}}[data-x=chop]{transform-origin:50% 100%;animation:c-hop 3.6s ease-in-out infinite}" +
  "@media(prefers-reduced-motion:reduce){[data-x^=c]{animation:none!important}}";
