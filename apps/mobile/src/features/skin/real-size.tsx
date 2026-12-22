/**
 * 電腦上「看得到比較多」的畫面（杜杜龍 2026-12-22，規範見 docs/rules/ui-templates.md）。
 * 全站在電腦瀏覽器是整頁等比例放大（lib/narrow-zoom.ts），等效寬度只有 820～1000；管理後台要把三種身分並排，就用 <DeskSize> 把這一頁縮回接近原尺寸。
 * 只影響包在裡面的內容；手機、平板、直式視窗完全不變（zoom＝1）。
 */
import { createContext, useContext, type ReactNode } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import { pageZoom } from "@/lib/page-zoom";
import { useLayout } from "@/theme/layout";

/** 電腦版排版的基準大小：視窗再大就跟著一起放大，字不會太小。 */
const BASE_W = 1360;
const BASE_H = 780;
const WIDE = 1000;

const DeskCtx = createContext(false);
/** 現在是不是電腦版的寬排法。 */
export const useWide = (): boolean => useContext(DeskCtx);

export function DeskSize({ children }: { children: ReactNode }) {
  const { width, height } = useLayout();
  const z = Platform.OS === "web" ? pageZoom() : 1;
  const w = width * z, h = height * z;
  const wide = w >= WIDE && w > h;
  const fit = wide && z > 1 ? Math.min(z, Math.max(1, Math.min(w / BASE_W, h / BASE_H))) / z : 1;
  return (
    <DeskCtx.Provider value={wide}>
      <View style={[{ flex: 1 }, fit !== 1 && ({ zoom: fit } as unknown as ViewStyle)]}>{children}</View>
    </DeskCtx.Provider>
  );
}
