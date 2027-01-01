/** 「台北 101 煙火夜」的小裝飾：沒有封面時的圖、頁首、聊天室的背景。App（app/trims.tsx）和伺服器先畫的（stage.ts）共用。 */
import { type SceneArt, sceneArt } from "../../kit/src/theme/cover-art.ts";
import { CARD_CITY } from "./pics.ts";

export const COVER_CITY = (dark: boolean): string => CARD_CITY(dark, -240);
/** 沒有封面時的那張：亮著燈的城市，和個人資料卡同一張，左邊裁短（一頁會出現幾十張，要小）。 */
export const coverArt = (dark: boolean): SceneArt => sceneArt(COVER_CITY(dark));
/** 成就、排行榜、邀請頁最上面的天空：往下淡掉，字一樣看得清楚。 */
export const crownSky = (dark: boolean): string => (dark ? "linear-gradient(#2A2468,#1A1644 55%,#12102A00)" : "linear-gradient(#C9C0EE,#E4DFF6 55%,#F3F1FA00)");
/** 聊天室：對方的名字、時間直接寫在上面，所以顏色要夠淡（深色模式要夠深）。 */
export const chatSky = (dark: boolean): string => (dark ? "linear-gradient(#0B0D26,#17143A)" : "linear-gradient(#CDC6EE,#E8E3F7)");
/** 小圖放進樣式裡（拿掉只有網頁裡才有用的記號；只換掉一定要換的字，小一點）。 */
export const picUrl = (svg: string): string => `url("data:image/svg+xml,${svg.replace(/ (?:style|class|data-x)="[^"]*"/g, "").replace(/[%#<>"]/g, encodeURIComponent)}")`;
