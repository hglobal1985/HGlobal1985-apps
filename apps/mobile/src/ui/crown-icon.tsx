import Svg, { Path } from "react-native-svg";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 皇冠圖示（我的成功之路，杜杜龍 2026-12-06）：Ionicons 沒有皇冠，自己畫成實心 SVG，
 * 風格與其他專區標題的 Ionicons 實心圖示一致；尺寸、顏色用法同 Ionicons（size、color）。
 */
export function CrownIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size * UI_SCALE} height={size * UI_SCALE} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M2.5 6.5 7.6 11 12 3.5 16.4 11l5.1-4.5-1.8 11.5H4.3zM4.5 19.5h15V22h-15z" fill={color} />
    </Svg>
  );
}
