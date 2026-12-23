import { UI_SCALE } from "@/theme/ui-scale";
import { elderTextScale } from "./elder-mode";

/**
 * 圖示「實際畫出來」的大小（杜杜龍 2026-12-21 iPad 回報：聊天頁右上角三顆按鈕擠在一起、名字旁的鈴鐺塞滿圓圈糊成一團）。
 * lib/global-scale.ts 會把圖示放大兩次（外層 size × 平板倍數，裡面的字型圖示再 × 平板倍數 × 至尊模式倍數），
 * 所以平板上寫 size 26 的圖示實際約 44。放圖示的按鈕、圓圈如果寫死寬高（例如 36、16），在平板就會被圖示撐爆。
 * 凡是「外框尺寸寫死、裡面放圖示」的地方，外框一律用這裡算：iconPx(圖示 size) ＝ 圖示實際大小；iconScale() ＝ 倍數。手機是 1 倍，不變。
 */
export const iconScale = () => UI_SCALE * UI_SCALE * elderTextScale();
/** 反過來：要圖示在平板「實際畫出來」剛好是 px 大小時，size 要給多少（例如播放圓圈要和大頭照一樣大）。手機不變。 */
export const iconSizeFor = (px: number) => px / (UI_SCALE * UI_SCALE);
export const iconPx = (size: number) => Math.round(size * iconScale());
