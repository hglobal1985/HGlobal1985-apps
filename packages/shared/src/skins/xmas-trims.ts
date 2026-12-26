/** 「雪夜耶誕」的小裝飾：文字封面、頁首、聊天室的背景。App（packages/kit/src/skin/xmas/trims.tsx）和伺服器先畫的（apps/app/stage/view/skins.ts）共用。 */
import { HAT, XMAS_WOODS } from "./xmas-pics.ts";
import { LIGHTS, SNOW, SNOW_DARK } from "./xmas.ts";
import { XMAS_HILLS, XMAS_NIGHT } from "./xmas-sky.ts";

const uri = (svg: string): string => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const arm = '<path d="M0 0V-46M0-30l-13-12M0-30l13-12M0-16l-9-8M0-16l9-8"/>';
/** 一片很淡的大雪花，墊在課名後面。 */
const big = (ink: string): string =>
  uri(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g transform="translate(50 50)" stroke="${ink}" stroke-width="5" stroke-linecap="round" fill="none">${[0, 60, 120, 180, 240, 300].map((d) => `<g transform="rotate(${d})">${arm}</g>`).join("")}</g></svg>`);
/** 沒有封面的那張文字封面：上緣積雪、兩個角落各一片大雪花。全部是背景圖，一列幾十張也不會慢。 */
export const coverArt = (dark: boolean) => {
  const [snow, flake] = dark ? [SNOW_DARK, big("rgba(255,255,255,.13)")] : [SNOW, big("rgba(255,255,255,.62)")];
  return {
    backgroundImage: `url("${snow.src}"),${flake},${flake}`,
    backgroundRepeat: "repeat-x,no-repeat,no-repeat",
    backgroundSize: `${snow.w}px ${snow.h}px,auto 78%,auto 46%`,
    backgroundPosition: "0 0,-9% 128%,106% 22%",
  };
};
/** 成就、排行榜、邀請頁最上面的天空：往下淡掉，字一樣看得清楚。 */
export const crownSky = (dark: boolean): string => (dark ? "linear-gradient(#1B4059,#12283B 55%,#0D141C00)" : "linear-gradient(#BBD9EE,#DDEBF5 55%,#F2F6FA00)");
/** 聊天室：下雪的傍晚。對方的名字、時間直接寫在上面，所以顏色要夠淡（深色模式要夠深）。 */
export const chatSky = (dark: boolean): string => (dark ? "linear-gradient(#0B1622,#142A3C)" : "linear-gradient(#A3C6E0,#DCEAF4)");
/** 聊天室最下面遠遠的雪丘和樹。 */
export const chatWoods = (dark: boolean): string => XMAS_WOODS(dark);
/** 小圖放進樣式裡（拿掉只有網頁裡才有用的記號）。 */
export const picUrl = (svg: string): string => uri(svg.replace(/ (?:style|class|data-x)="[^"]*"/g, ""));
/** 一塊 180×180 的雪，上下左右接得起來：整片往下移一塊的高度，看起來就是一直在下雪。 */
export const snowy = (n: number, seed: number, r: number): string => {
  const at = (i: number, k: number) => Math.abs(Math.sin((i + 1) * k + seed) * 43758.5) % 1;
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">${Array.from({ length: n }, (_, i) => `<circle cx="${Math.round(8 + at(i, 12.9) * 164)}" cy="${Math.round(8 + at(i, 78.2) * 164)}" r="${(r + at(i, 39.4) * r).toFixed(1)}" fill="#fff"/>`).join("")}</svg>`);
};
/** 升級中、沒有網路的整頁（apps/learn/src/shell/down.ts）：下雪的晚上，小樹苗戴著聖誕帽。s＝要不要穿的條件。 */
export const xmasDown = (s: string): string => `${s} body{background:${picUrl(XMAS_HILLS)} 0 100%/100% 88px no-repeat,${XMAS_NIGHT};color:#fff;overflow:hidden}${s} p{color:#D5E3EE}${s} button{background:#C8303B;color:#fff}
${s} body:before,${s} body:after{content:"";position:fixed;pointer-events:none;left:0;right:0;top:-180px;bottom:0;background:url("${LIGHTS.src}") 0 180px/${LIGHTS.w}px ${LIGHTS.h}px repeat-x}${s} body:after{background:${snowy(8, 3, 1.6)}}
${s} body>*{position:relative;z-index:1}${s} h1:before{content:"";position:absolute;left:-34px;top:-20px;width:46px;height:37px;background:${picUrl(HAT)} 0 0/100% 100% no-repeat;transform:rotate(-14deg)}
@media(prefers-reduced-motion:no-preference){${s} body:after{animation:xdn 8s linear infinite}@keyframes xdn{to{transform:translateY(180px)}}${s} h1:before{animation:xhw 2.6s ease-in-out infinite alternate}@keyframes xhw{from{transform:rotate(-19deg)}to{transform:rotate(-8deg)}}}`;
