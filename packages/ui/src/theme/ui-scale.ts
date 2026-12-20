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

/**
 * 平板的「文字」倍數（杜杜龍 2026-12-21 用 iPad 回報「整體字體太小，請放大」）：文字另外用比較大的倍數，
 * 圖示、按鈕與工具列高度維持 TABLET_UI_SCALE（圖示在平板實際已經是 1.69 倍，再放大會把按鈕撐爆）。
 * 手機、電腦的文字倍數和 UI_SCALE 一樣（不變）。至尊模式不吃這個倍數（它有自己的字體倍數與大字版面，見 lib/text-scale.ts）。
 * 要調平板字體大小只改 TABLET_TEXT_SCALE 這一個數字；改完一定要用 iPad 直式 820×1180、橫式 1180×820 截圖檢查有沒有字被切掉或擠出去。
 */
export const TABLET_TEXT_SCALE = 1.8; // 2026-12-21 杜杜龍：iPad 字還要再大一些（1.6 → 1.8）
/** 平板的「間距」倍數（杜杜龍 2026-12-21：按鈕、區塊太擠，要像手機一樣有適當距離）：tokens.ts 的 space 全部乘上它。手機、電腦維持 1。 */
export const TABLET_SPACE_SCALE = 1.5;
/** 本機巡檢用：在本機測試站（localhost）可以用 sessionStorage 的 hg-text-scale 暫時換一個文字倍數來截圖比較；正式站不會讀。 */
function localOverride(): number | null {
  try {
    if (typeof location === "undefined" || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return null;
    const v = Number(sessionStorage.getItem("hg-text-scale"));
    return v >= 1 && v <= 3 ? v : null;
  } catch {
    return null;
  }
}
export const TEXT_SCALE = IS_TABLET ? (localOverride() ?? TABLET_TEXT_SCALE) : UI_SCALE;

export const SPACE_SCALE = IS_TABLET ? TABLET_SPACE_SCALE : 1;
