/**
 * 「雪夜耶誕」怎麼動：全部寫成樣式，交給瀏覽器動，不佔程式的時間。App（kit 的 skin/xmas/dress.web.ts）和伺服器送的小網頁（登入頁）共用。
 * 整塊在畫面上移動的（雪花、雪橇、火車）只用位移和旋轉；向量圖裡面的小動作用一格一格變的，手機不用每一刻都重畫。
 */
import { TWINKLE } from "./paint.ts";

/** 左右擺著落下：一圈分八格，far 擺多遠、to 落到哪裡。 */
const fall = (name: string, far: number, to: string, turn: number): string =>
  `@keyframes ${name}{${Array.from({ length: 9 }, (_, i) => `${i * 12.5}%{transform:translate3d(${(Math.sin((i / 4) * Math.PI) * far).toFixed(1)}px,calc(-30px + ${to}*${i / 8}),0) rotate(${(turn * i) / 8}deg)}`).join("")}}`;
export const XMAS_MOVES =
  TWINKLE +
  fall("x-fall0", 16, "106vh", 300) +
  fall("x-fall1", -24, "106vh", -240) +
  fall("x-fall2", 34, "106vh", 420) +
  fall("x-near", 9, "230px", 200) +
  [0, 1, 2].map((i) => `[data-x=fall${i}]{animation:x-fall${i} 12s linear infinite}`).join("") +
  "@keyframes x-slow{to{transform:rotate(360deg)}}[data-x=slow]{animation:x-slow 16s linear infinite}[data-x=near]{animation:x-near 7s linear infinite}" +
  // 一直穿過去：外面那一層和場景一樣寬，所以位移 100% 剛好就是走完整個場景。
  "@keyframes x-train{from{transform:translate3d(-200px,0,0)}to{transform:translate3d(100%,0,0)}}[data-x=train]{animation:x-train 15s linear infinite}" +
  "@keyframes x-sleigh{0%{transform:translate3d(-220px,16px,0) rotate(-5deg)}22%{transform:translate3d(42%,-12px,0) rotate(-1deg)}45%,100%{transform:translate3d(108%,8px,0) rotate(5deg)}}[data-x=sleigh]{animation:x-sleigh 24s linear infinite}" +
  "@keyframes x-gallop{50%{transform:translateY(-3px) rotate(-5deg)}}[data-x=gallop]{transform-box:fill-box;transform-origin:50% 100%;animation:x-gallop .46s steps(2) infinite}" +
  "@keyframes x-flap{50%{transform:rotate(16deg)}}[data-x=flap]{transform-box:fill-box;transform-origin:100% 50%;animation:x-flap .6s steps(2) infinite}" +
  "@keyframes x-wave{0%,60%,100%{transform:none}10%,30%,50%{transform:rotate(-26deg)}20%,40%{transform:rotate(12deg)}}[data-x=wave]{transform-box:fill-box;transform-origin:0 100%;animation:x-wave 3.2s ease-in-out infinite}" +
  "@keyframes x-roll{to{transform:rotate(360deg)}}[data-x=roll]{animation:x-roll 1.2s steps(12) infinite}" +
  "@keyframes x-puff{0%{transform:none;opacity:.9}100%{transform:translate(-16px,-22px) scale(2.200);opacity:0}}[data-x=puff1],[data-x=puff2]{transform-box:fill-box;transform-origin:50% 50%;animation:x-puff 1.8s steps(9) infinite}[data-x=puff2]{animation-delay:-.9s}" +
  "@keyframes x-lamp{0%,70%{opacity:1}71%,90%{opacity:0}}[data-x=b1]{animation:x-lamp 9s step-end infinite}[data-x=b2]{animation:x-lamp 13s step-end -5s infinite}[data-x=b3]{animation:x-lamp 11s step-end -8s infinite}" +
  "@keyframes x-blink{50%{opacity:.5}}[data-x=blink]{animation:x-blink 1.4s steps(2) infinite}" +
  "@keyframes x-wiggle{0%,72%,100%{transform:rotate(var(--r,0deg))}78%,90%{transform:rotate(calc(var(--r,0deg) - 11deg))}84%,96%{transform:rotate(calc(var(--r,0deg) + 9deg))}}[data-x=wiggle]{transform-origin:50% 30%;animation:x-wiggle 4.5s ease-in-out infinite}" +
  "@keyframes x-hat{0%{transform:translateY(-16px) rotate(-60deg) scale(.4);opacity:0}45%{transform:translateY(3px) rotate(-6deg) scale(1.150)}70%{transform:rotate(-26deg)}100%{transform:rotate(-16deg)}}[data-x=hat]{transform:rotate(-16deg);transform-origin:50% 100%;animation:x-hat .7s cubic-bezier(.3,1.350,.45,1)}" +
  "@keyframes x-swing{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}[data-x=swing]{transform-box:fill-box;transform-origin:50% 0;animation:x-swing 3.4s ease-in-out infinite}" +
  "@media(prefers-reduced-motion:reduce){[data-x]{animation:none!important}}";
/** 平常看不到的小聖誕帽（讀取中的小瓢蟲、進度條上的小瓢蟲）。 */
export const XMAS_HAT_ON = "[data-skin=xmas] [data-hat]{display:inline}";
