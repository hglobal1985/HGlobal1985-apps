/** 這台裝置的樣子（網頁版）。 */
import { useSyncExternalStore } from "react";
import { DESK_TEXT } from "./fit.ts";

export const isWeb = true;

const touch = (): boolean => (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
let tabletCache: boolean | null = null;
/** 觸控平板：螢幕短邊 600 以上（手機橫放不算）。開網頁時決定一次，不會變。 */
const tablet = (): boolean => (tabletCache ??= touch() && Math.min(screen.width, screen.height) >= 600);
export const useTablet = (): boolean => tablet();
/** 用滑鼠的電腦。 */
export const isDesk = (): boolean => !touch() || window.matchMedia("(hover: hover) and (pointer: fine)").matches;
/** 電腦的字放大幾倍（伺服器寫在 <html data-desk>，後台可以改）；手機、平板是 1。 */
export const deskText = (): number => (isDesk() && !tablet() ? (Number(document.documentElement.dataset.desk) || DESK_TEXT) / 100 : 1);

/**
 * 手機是不是橫著拿。不可以用「寬比高大」判斷：鍵盤打開時 iPhone 只把看得到的高度變矮，直拿會被誤認成橫拿、版面整個跳掉
 * （2026-12-23 真的發生過：點輸入框整頁重新載入）。先問螢幕自己回報的方向。
 */
function landscape(): boolean {
  const layout = window.matchMedia("(orientation: landscape)").matches;
  // 電腦、平板的視窗可以只佔半個螢幕，要看視窗；只有手機一定佔滿螢幕，才問螢幕方向。
  if (!/iPhone|iPod/.test(navigator.userAgent)) return layout;
  const kind = (screen as { orientation?: { type?: string } }).orientation?.type;
  if (kind) return kind.startsWith("landscape");
  const deg = (window as unknown as { orientation?: number }).orientation;
  return typeof deg === "number" ? Math.abs(deg) === 90 : layout;
}
function onTurn(fn: () => void): () => void {
  window.addEventListener("resize", fn);
  window.addEventListener("orientationchange", fn);
  return () => {
    window.removeEventListener("resize", fn);
    window.removeEventListener("orientationchange", fn);
  };
}
export const useLandscape = (): boolean => useSyncExternalStore(onTurn, landscape, () => false);
/** 平板的一欄大約多寬：橫拿時左邊有主選單、內容常常分兩欄。只有平板在用，其他一律 0（視窗變寬變窄才不用整個重畫）。 */
const column = (): number => (!tablet() ? 0 : innerWidth >= 900 ? (innerWidth - 232) / 2 : innerWidth);
export const useColumn = (): number => useSyncExternalStore(onTurn, column, () => 0);

let fontCache: number | null = null;
/** 手機系統的字體倍數。iPhone／iPad 的 Safari 可以量到（標準是 17）；其他瀏覽器量不到就當 1。 */
export function systemFont(): number {
  if (fontCache !== null) return fontCache;
  if (!document.body) return 1;
  try {
    const el = document.createElement("span");
    el.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
    el.textContent = "字";
    document.body.appendChild(el);
    const px = parseFloat(getComputedStyle(el).fontSize);
    el.remove();
    // 不認得這個字體名稱的瀏覽器會回一般網頁的 16，不可以拿來除。
    fontCache = CSS.supports("font", "-apple-system-body") && px > 1 ? px / 17 : 1;
  } catch {
    fontCache = 1;
  }
  return fontCache;
}

let calm: MediaQueryList | null = null;
const slow = (): MediaQueryList => (calm ??= window.matchMedia("(prefers-reduced-motion: reduce)"));
export const useReducedMotion = (): boolean =>
  useSyncExternalStore(
    (fn) => {
      const m = slow();
      m.addEventListener("change", fn);
      return () => m.removeEventListener("change", fn);
    },
    () => slow().matches,
    () => false,
  );
