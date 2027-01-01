/** 「賀新年」的小裝飾：沒有封面時的圖、頁首、聊天室的背景。App（app/trims.tsx）和伺服器先畫的（stage.ts）共用。 */
import { type SceneArt, sceneArt } from "../../kit/src/theme/cover-art.ts";
import { CARD_STREET } from "./pics.ts";

export const COVER_STREET = (dark: boolean): string => CARD_STREET(dark, -240);
/** 沒有封面時的那張：亮著燈的年街和三隻小羊，和個人資料卡同一張，左邊裁短（一頁會出現幾十張，要小）。 */
export const coverArt = (dark: boolean): SceneArt => sceneArt(COVER_STREET(dark));
/** 成就、排行榜、邀請頁最上面的天空：往下淡掉，字一樣看得清楚。 */
export const crownSky = (dark: boolean): string => (dark ? "linear-gradient(#6A1420,#34100F 55%,#190D0C00)" : "linear-gradient(#FFD3B8,#FCE7D6 55%,#FBF5EE00)");
/** 聊天室：對方的名字、時間直接寫在上面，所以顏色要夠淡（深色模式要夠深）。 */
export const chatSky = (dark: boolean): string => (dark ? "linear-gradient(#1A0A0C,#2C1210)" : "linear-gradient(#F8DCCB,#FBEBDD)");
export { picUrl } from "./url.ts";
