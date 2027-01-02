/** 這台裝置的樣子（手機 App 版）。網頁版是 device.web.ts。 */
import { PixelRatio, useWindowDimensions } from "react-native";

export const isWeb = false;
/** 觸控平板（螢幕短邊 600 以上）。 */
export function useTablet(): boolean {
  const { width, height } = useWindowDimensions();
  return Math.min(width, height) >= 600;
}
/** 用滑鼠的電腦。 */
export const isDesk = (): boolean => false;
export const deskText = (): number => 1;
export function useLandscape(): boolean {
  const { width, height } = useWindowDimensions();
  return width > height;
}
/** 平板的一欄大約多寬（網頁版的說明在 device.web.ts）。 */
export function useColumn(): number {
  const { width } = useWindowDimensions();
  return !useTablet() ? 0 : width >= 900 ? (width - 232) / 2 : width;
}
/** 手機系統的字體倍數。 */
export const systemFont = (): number => PixelRatio.getFontScale() || 1;
/** 有沒有打開「減少動態效果」。 */
export { useReducedMotion } from "./reduced.ts";
