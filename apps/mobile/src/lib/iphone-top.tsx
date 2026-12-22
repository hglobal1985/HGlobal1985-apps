import type { ReactNode } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * iPhone 上方工具列往下移一點（杜杜龍 2026-12-22：「上方的工具列按鈕太靠近向上的邊緣，很難按得到」；規則見 docs/rules/layout-responsive.md）。
 * iPhone 最上緣那一條會被系統拿去用（點了捲回頁首、下滑開通知），按鈕貼著狀態列很難點到。
 * 全站的上方工具列都讀同一個「上方安全距離」，所以只在這裡加，不要在各頁自己加：
 * ① 直拿的 iPhone 一律多留 TOP_EXTRA；
 * ② 主畫面 App 畫面延伸到狀態列底下、但瀏覽器剛開啟時回報 0（少數版本會這樣）：用機型的狀態列高度補上。
 * iPad、安卓、電腦、橫放完全不變。
 */
export const TOP_EXTRA = 12;
const IPHONE = Platform.OS === "web" && typeof navigator !== "undefined" && /iPhone|iPod/.test(navigator.userAgent);

function standalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches;
}

/** 主畫面 App 的狀態列高度（量不到時才用）：動態島機型 59、瀏海機型 47、有 Home 鍵的 20；畫面沒有延伸到狀態列底下＝0。 */
function statusBarOf(winH: number): number {
  const full = Math.max(screen.width, screen.height);
  if (!standalone() || full - winH > 40) return 0;
  return full >= 852 && ![896, 926].includes(full) ? 59 : full >= 812 ? 47 : 20;
}

export function IphoneTopInset({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  if (!IPHONE || width > height) return <>{children}</>;
  const real = insets.top > 0 ? insets.top : statusBarOf(height);
  return <SafeAreaInsetsContext.Provider value={{ ...insets, top: real + TOP_EXTRA }}>{children}</SafeAreaInsetsContext.Provider>;
}

/** 狀態列本身的高度（扣掉多留的那一段）：狀態列底色只塗這麼高。 */
export function useStatusBarHeight(): number {
  const { top } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return IPHONE && width <= height ? Math.max(0, top - TOP_EXTRA) : top;
}
