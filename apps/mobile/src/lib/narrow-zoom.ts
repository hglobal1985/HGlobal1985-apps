import { Dimensions, Platform } from "react-native";
import { setPageZoom } from "@/lib/page-zoom";

/**
 * 電腦瀏覽器（網頁、非觸控）整頁等比例放大（杜杜龍 2026-12-07）：整個畫面（文字、按鈕、圖片、間距、底部選單）一起放大，
 * 元件不用各寫一套尺寸，也不會到某個寬度又變回小字：
 * - 直式、寬度 < 700：照手機版面（基準寬 390），倍數＝視窗寬 ÷ 390。
 * - 直式、寬度 ≥ 700：平板直式版面（基準 820×1180），倍數取寬高比例較小的那個。
 * - 橫式：平板／電腦橫式版面（基準 1180×820），倍數取寬高比例較小的那個。
 * 倍數最小 1（視窗比基準小就不縮小）。做法：CSS zoom 套在 body，並讓 React Native 看到的視窗大小＝實際視窗 ÷ 倍數，
 * 所以版面計算（手機／平板／電腦哪一種）都用放大後的「等效尺寸」。真的手機、平板（觸控）不套用。
 */
const MAX_ZOOM = 4;

export function zoomFor(w: number, h: number): number {
  const [bw, bh] = w >= h ? [1180, 820] : w < 700 ? [390, 0] : [820, 1180];
  const z = Math.min(bh ? Math.min(w / bw, h / bh) : w / bw, MAX_ZOOM);
  return z > 1.02 ? z : 1;
}

let current = 1;

export function installNarrowZoom(): void {
  if (Platform.OS !== "web" || typeof window === "undefined" || typeof document === "undefined") return;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
  if (touch) return;
  const D = Dimensions as unknown as { get: (k: string) => { width: number; height: number }; addEventListener: (t: string, h: (d: { window: { width: number; height: number } }) => void) => { remove: () => void } };
  const realGet = D.get.bind(D);
  const realAdd = D.addEventListener.bind(D);
  const fix = (d: { width: number; height: number }) => (current === 1 ? d : { ...d, width: Math.round(d.width / current), height: Math.round(d.height / current) });
  D.get = (k: string) => (k === "window" ? fix(realGet(k)) : realGet(k));
  D.addEventListener = (t, h) => realAdd(t, (d) => h({ ...d, window: fix(d.window) }));
  const apply = () => {
    const z = zoomFor(window.innerWidth, window.innerHeight);
    const changed = z !== current;
    current = z;
    setPageZoom(z);
    const el = document.body;
    const style = el.style as CSSStyleDeclaration & { zoom: string };
    if (z === 1) {
      style.zoom = "";
      el.style.removeProperty("height");
      el.style.removeProperty("width");
    } else {
      style.zoom = String(z);
      el.style.height = `${100 / z}vh`;
      el.style.width = `${100 / z}vw`;
    }
    if (changed) (window.visualViewport ?? window).dispatchEvent(new Event("resize")); // 讓版面用新的等效尺寸重算
  };
  apply();
  (window.visualViewport ?? window).addEventListener("resize", apply);
}
