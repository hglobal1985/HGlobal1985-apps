import { Platform } from "react-native";

/**
 * 介面整體放大倍數（杜杜龍 2026-11-18：iPad 的字體與按鈕要比手機大很多；圖片展示尺寸不動）。
 * 開啟網站時決定一次：觸控平板（螢幕短邊 ≥ 600，例如 iPad）1.3 倍；電腦寬螢幕（≥ 900、非觸控）1.1 倍；手機 1 倍。
 * 套用範圍：全站所有文字（lib/global-scale.ts 統一處理，連沒用 AppText 的也有）、所有圖示、按鈕與工具列高度（tokens.ts 的 minTouch、barHeight）。
 * 圖片、海報、封面、影片舞台的尺寸不受影響。要調大小只改這裡的兩個數字。
 * 注意：不用瀏覽器 viewport 放大（iPad Safari 不一定理會，而且會連圖片一起放大）。
 */
export const TABLET_UI_SCALE = 1.3;
export const DESKTOP_UI_SCALE = 1; // 電腦不再逐元件放大（杜杜龍 2026-12-07），改由 lib/narrow-zoom.ts 整頁等比例放大

/** 這台是觸控平板嗎（螢幕短邊 ≥ 600，例如 iPad；手機橫放不算）。開啟網站時決定一次。 */
function tablet(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined" || typeof screen === "undefined") return false;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
  return touch && Math.min(screen.width, screen.height) >= 600;
}
export const IS_TABLET = tablet();

function decide(): number {
  if (Platform.OS !== "web" || typeof window === "undefined" || typeof screen === "undefined") return 1;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
  if (touch) return IS_TABLET ? TABLET_UI_SCALE : 1;
  return window.innerWidth >= 900 ? DESKTOP_UI_SCALE : 1;
}
export const UI_SCALE = decide();
