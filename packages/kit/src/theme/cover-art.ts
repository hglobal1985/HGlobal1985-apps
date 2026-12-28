/**
 * 沒有封面的課程、清單：用佈景的風景當底、名稱大大的寫在正中間（杜杜龍 2026-12-28）。
 * App（ui/text-cover.tsx）和伺服器先畫的（apps/app/stage/view/real）共用這一份，換手時才不會跳。
 * 風景是背景圖、不是一個個畫出來的，一次出現幾十張也不會慢。底色是那一款的主選單顏色（navBar），上面一律白字。
 */
import { CAMPUS } from "../skin/bits.ts";
import { dark } from "./tokens.ts";

/** 風景上面壓一層淡淡的深色，白字才看得清楚。 */
const SCRIM = "linear-gradient(rgba(0,0,0,.18),rgba(0,0,0,.34))";
/** 一張風景變成背景圖；gold＝圖裡沒寫死的那個顏色（果子）。 */
export const sceneArt = (svg: string, gold = dark.gold) => ({
  backgroundImage: `${SCRIM},url("data:image/svg+xml,${encodeURIComponent(svg.replace(/ (?:style|class|data-x)="[^"]*"/g, "").replace(/currentColor/g, gold))}")`,
  backgroundSize: "100% 100%",
  backgroundRepeat: "no-repeat",
});
export type SceneArt = ReturnType<typeof sceneArt>;
/** 寫進樣式表用的同一張。 */
export const sceneCss = (x: SceneArt): string => x.backgroundImage.replace(/^(.*?\)\)),url/, "$1 0 0/100% 100% no-repeat,url") + " 0 0/100% 100% no-repeat";
/** 經典校園，和還沒畫自己那一張的佈景。 */
export const CAMPUS_ART = sceneArt(CAMPUS);
export const COVER_SHADOW = "0 1px 3px rgba(0,0,0,.9),0 0 10px rgba(0,0,0,.55)";
/** 封面上的名稱最大、最小多大：w＝封面多寬。 */
export const coverText = (w: number): readonly [max: number, min: number] => [Math.min(64, w * 0.17), 10];
