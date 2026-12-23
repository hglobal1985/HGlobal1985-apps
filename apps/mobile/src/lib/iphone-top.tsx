import { useMemo, type ReactNode } from "react";
import { Platform } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsLandscape } from "@/lib/orientation";

/**
 * iPhone 上方工具列往下移一點（杜杜龍 2026-12-22：「上方的工具列按鈕太靠近向上的邊緣，很難按得到」；規則見 docs/rules/layout-responsive.md）。
 * iPhone 最上緣那一條會被系統拿去用（點了捲回頁首、下滑開通知），按鈕貼著狀態列很難點到。
 * 全站的上方工具列都讀同一個「上方安全距離」，所以只在這裡加，不要在各頁自己加：
 * ① 直拿的 iPhone 一律多留 TOP_EXTRA；
 * ② 主畫面 App 畫面延伸到狀態列底下、但瀏覽器剛開啟時回報 0（少數版本會這樣）：用機型的狀態列高度補上。
 * iPad、安卓、電腦、橫放完全不變。
 *
 * **這一層包住整個 App，永遠要回傳同一種外殼、只換裡面的數值**（杜杜龍 2026-12-23）：以前橫放時改回傳另一種外殼，
 * React 就把整個 App 拆掉重建；而鍵盤打開也被誤認成橫放，所以 iPhone 每點一次輸入框就整個重新載入。
 * 檢查：apps/mobile/scripts/check-iphone-shell.mjs（鍵盤、轉橫都不可以重建）。
 */
export const TOP_EXTRA = 12;
const IPHONE = Platform.OS === "web" && typeof navigator !== "undefined" && /iPhone|iPod/.test(navigator.userAgent);

function standalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches;
}

/** 主畫面 App 的狀態列高度（量不到時才用）：動態島機型 59、瀏海機型 47、有 Home 鍵的 20；畫面沒有延伸到狀態列底下＝0。 */
function statusBar(): number {
  const full = Math.max(screen.width, screen.height);
  // 網頁排版的高度（不受鍵盤影響）；用「看得到的高度」的話，鍵盤一開工具列就會跳上去。
  const winH = document.documentElement.clientHeight || window.innerHeight;
  if (!standalone() || full - winH > 40) return 0;
  return full >= 852 && ![896, 926].includes(full) ? 59 : full >= 812 ? 47 : 20;
}

export function IphoneTopInset({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const land = useIsLandscape();
  const { top, right, bottom, left } = insets;
  const value = useMemo(() => ({ top: IPHONE && !land ? (top > 0 ? top : statusBar()) + TOP_EXTRA : top, right, bottom, left }), [land, top, right, bottom, left]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}

/** 狀態列本身的高度（扣掉多留的那一段）：狀態列底色只塗這麼高。 */
export function useStatusBarHeight(): number {
  const { top } = useSafeAreaInsets();
  const land = useIsLandscape();
  return IPHONE && !land ? Math.max(0, top - TOP_EXTRA) : top;
}
