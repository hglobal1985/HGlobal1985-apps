import { TEXT_SCALE, UI_SCALE } from "@/theme/ui-scale";
import { elderTextScale, getElder } from "./elder-mode";

/**
 * 全站文字實際會被放大幾倍（lib/global-scale.ts 畫每一個字時乘的倍數；杜杜龍 2026-12-21 平板文字另外放大）。
 * - 超派模式：手機 1、電腦 1、平板＝TABLET_TEXT_SCALE（theme/ui-scale.ts）。
 * - 至尊模式：平板／電腦倍數 × 至尊字體倍數（和以前一樣，不吃平板文字倍數）。
 * 自己量字寬、要「先除掉全站倍數再算字級」的地方一律用這個，不要再寫 UI_SCALE * elderTextScale()。
 */
export const textScale = (): number => (getElder().on ? UI_SCALE * elderTextScale() : TEXT_SCALE);
