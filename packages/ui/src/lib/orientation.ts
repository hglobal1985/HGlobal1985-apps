import { useEffect, useState } from "react";
import { Platform } from "react-native";

/**
 * 手機是不是橫著拿（杜杜龍 2026-12-23 iPhone 錄影：點輸入框，整個 App 重新載入、鍵盤馬上收掉，一個字都打不進去）。
 *
 * **不可以用「寬 > 高」判斷**：鍵盤打開時，iPhone 的 Safari 與 LINE 等內建瀏覽器只把「看得到的高度」變矮
 * （402×651 → 402×300），寬就比高大了，直拿被誤認成橫拿。react-native-web 的 useWindowDimensions 給的正是這個變矮的高度。
 * 這裡依序問：螢幕自己回報的方向 → 舊版 iPhone 的 window.orientation → 瀏覽器排版用的方向（不受鍵盤影響）。
 */
export function isLandscape(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const layout = window.matchMedia?.("(orientation: landscape)").matches ?? window.innerWidth > window.innerHeight;
  // 電腦、平板的視窗可以只佔半個螢幕：螢幕是橫的、視窗卻是直的，要看視窗。只有手機（一定佔滿螢幕）才問螢幕方向。
  if (!/iPhone|iPod/.test(navigator.userAgent)) return layout;
  const type = (screen as Screen & { orientation?: { type?: string } }).orientation?.type;
  if (type) return type.startsWith("landscape");
  const o = (window as unknown as { orientation?: number }).orientation;
  return typeof o === "number" ? Math.abs(o) === 90 : layout;
}

/** 跟著手機轉向更新；鍵盤開關時不會變。 */
export function useIsLandscape(): boolean {
  const [land, setLand] = useState(isLandscape);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const on = () => setLand(isLandscape());
    const so = (screen as Screen & { orientation?: EventTarget }).orientation;
    on();
    window.addEventListener("resize", on);
    window.addEventListener("orientationchange", on);
    so?.addEventListener?.("change", on);
    return () => {
      window.removeEventListener("resize", on);
      window.removeEventListener("orientationchange", on);
      so?.removeEventListener?.("change", on);
    };
  }, []);
  return land;
}
