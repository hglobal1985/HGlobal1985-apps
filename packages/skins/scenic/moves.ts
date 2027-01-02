/**
 * 風景款怎麼動：寫成樣式交給瀏覽器動，不佔程式的時間。只用位移、縮放、旋轉、透明度。App（app/dress.web.ts）和登入頁共用。
 * 名字都用 v 開頭，不會和別款互相影響。
 */
const both = (name: string, frames: (k: 1 | -1) => string, how: string): string => ([1, -1] as const).map((k, i) => `@keyframes v-${name}${i}{${frames(k)}}[data-x=v${name}${i}]{opacity:0;animation:v-${name}${i} ${how}}`).join("");
export const MOVES =
  both("fall", (k) => `0%{transform:translate3d(0,-6vh,0) rotate(0);opacity:0}7%{opacity:1}28%{transform:translate3d(${k * 34}px,26vh,0) rotate(${k * 95}deg)}54%{transform:translate3d(${k * -12}px,54vh,0) rotate(${k * 190}deg)}80%{transform:translate3d(${k * 30}px,82vh,0) rotate(${k * 285}deg)}92%{opacity:1}100%{transform:translate3d(${k * 8}px,104vh,0) rotate(${k * 360}deg);opacity:0}`, "16s linear infinite") +
  both("rise", (k) => `0%{transform:translate3d(0,106vh,0);opacity:0}8%{opacity:1}30%{transform:translate3d(${k * 18}px,76vh,0)}55%{transform:translate3d(${k * -14}px,46vh,0)}80%{transform:translate3d(${k * 16}px,18vh,0)}90%{opacity:1}100%{transform:translate3d(0,-8vh,0);opacity:0}`, "18s linear infinite") +
  both("glow", (k) => `0%,100%{transform:translate3d(0,0,0) scale(.5);opacity:0}30%{transform:translate3d(${k * 14}px,-12px,0) scale(1);opacity:1}60%{transform:translate3d(${k * 26}px,-4px,0) scale(.7);opacity:.35}80%{transform:translate3d(${k * 16}px,8px,0) scale(1);opacity:.9}`, "9s ease-in-out infinite") +
  // 首頁圖上的東西：搖一搖、上下浮、左右擺、一亮一暗、慢慢飄、轉圈、跳起來。
  "@keyframes v-shake{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(.5px,-.7px,0)}50%{transform:translate3d(-.4px,0,0)}75%{transform:translate3d(.3px,-.5px,0)}}[data-x=vshake]{animation:v-shake .7s linear infinite}" +
  "@keyframes v-bob{0%,100%{transform:translate3d(0,0,0) rotate(-.7deg)}50%{transform:translate3d(0,-4px,0) rotate(.8deg)}}[data-x=vbob]{animation:v-bob 3.6s ease-in-out infinite}" +
  "@keyframes v-sway{0%,100%{transform:rotate(-2.4deg)}50%{transform:rotate(2.4deg)}}[data-x=vsway]{transform-origin:50% 100%;animation:v-sway 4.4s ease-in-out infinite}[data-x=vhang]{transform-origin:50% 0;animation:v-sway 4.4s ease-in-out infinite}" +
  "@keyframes v-lamp{0%,100%{opacity:.55;transform:scale(.94)}50%{opacity:1;transform:scale(1.06)}}[data-x=vlamp]{animation:v-lamp 2.6s ease-in-out infinite}" +
  "@keyframes v-drift{0%,100%{transform:translate3d(-9px,0,0)}50%{transform:translate3d(9px,0,0)}}[data-x=vdrift]{animation:v-drift 16s ease-in-out infinite}" +
  "@keyframes v-spin{to{transform:rotate(360deg)}}[data-x=vspin]{animation:v-spin 40s linear infinite}" +
  "@keyframes v-float{0%{transform:translate3d(0,26px,0);opacity:0}15%{opacity:1}80%{opacity:1}100%{transform:translate3d(10px,-120px,0);opacity:0}}[data-x=vfloat]{animation:v-float 9s linear infinite}" +
  "@keyframes v-steam{0%{transform:translate3d(0,8px,0) scale(.8);opacity:0}35%{opacity:.85}100%{transform:translate3d(5px,-16px,0) scale(1.25);opacity:0}}[data-x=vsteam]{animation:v-steam 4s ease-out infinite}" +
  "@keyframes v-dive{0%,46%{transform:translate3d(-34px,34px,0) rotate(-34deg);opacity:0}52%{opacity:1}70%{transform:translate3d(0,-10px,0) rotate(0);opacity:1}88%{opacity:1}94%,100%{transform:translate3d(36px,34px,0) rotate(38deg);opacity:0}}[data-x=vdive]{animation:v-dive 6s ease-in-out infinite}" +
  "@keyframes v-shoot{0%,84%{transform:translate3d(0,0,0);opacity:0}86%{opacity:1}96%,100%{transform:translate3d(-120px,64px,0);opacity:0}}[data-x=vshoot]{animation:v-shoot 8s linear infinite}" +
  "@keyframes v-pin{0%,100%{transform:scale(1) rotate(-6deg)}50%{transform:scale(.84) rotate(10deg)}}[data-x=vpin]{animation:v-pin 2.6s ease-in-out infinite}" +
  // 頭像旁邊的小東西。
  "@keyframes v-wig{0%,72%,100%{transform:rotate(-8deg)}78%,90%{transform:rotate(-20deg)}84%,96%{transform:rotate(4deg)}}[data-x=vwig]{animation:v-wig 4.5s ease-in-out infinite}" +
  "@media(prefers-reduced-motion:reduce){[data-x^=v]{animation:none!important;opacity:1!important}[data-x=vshoot],[data-x=vdive]{opacity:.95!important}}";
