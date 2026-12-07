import { Platform } from "react-native";

/**
 * 電腦瀏覽器視窗比手機寬（約 400～599px）時，整個畫面（文字、按鈕、圖片、間距）依視窗寬度「一起等比例放大」，
 * 看起來就是手機版放大，不是另外一套尺寸（杜杜龍 2026-12-07）。基準寬度 390；寬度到 600 以上走平板版面，不放大。
 * 只在網頁、非觸控裝置啟用（真的手機、平板不動）。用 CSS zoom 套在根節點：版面計算看到的是「寬度 ÷ 倍數」，元件不用各寫一套數值。
 */
const BASE = 390;
const MAX_W = 600;

export function installNarrowZoom(): void {
  if (Platform.OS !== "web" || typeof window === "undefined" || typeof document === "undefined") return;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
  if (touch) return;
  const apply = () => {
    const root = document.getElementById("root");
    if (!root) return;
    const w = window.innerWidth;
    const z = w > BASE + 10 && w < MAX_W ? w / BASE : 1;
    const style = root.style as CSSStyleDeclaration & { zoom: string };
    if (z === 1) {
      style.zoom = "";
      root.style.removeProperty("height");
      root.style.removeProperty("width");
    } else {
      style.zoom = String(z);
      root.style.height = `${100 / z}vh`;
      root.style.width = `${100 / z}vw`;
    }
  };
  apply();
  window.addEventListener("resize", apply);
}
