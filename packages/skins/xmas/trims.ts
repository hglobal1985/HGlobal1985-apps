/** 「雪夜耶誕」的小裝飾：沒有封面時的圖、頁首、聊天室的背景。App（app/trims.tsx）和伺服器先畫的（stage.ts）共用。 */
import { type SceneArt, sceneArt } from "../../kit/src/theme/cover-art.ts";
import { CARD_TOWN, XMAS_WOODS } from "./pics.ts";

const uri = (svg: string): string => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
/** 沒有封面時的那張：紅色夜空下的小鎮，和個人資料卡同一張（底色是 navBar）。 */
export const coverArt = (dark: boolean): SceneArt => sceneArt(CARD_TOWN(dark));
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
