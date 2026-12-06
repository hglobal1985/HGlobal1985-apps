import Svg, { Circle, Path, Rect } from "react-native-svg";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 專區標題列的品牌圖示（杜杜龍 2026-12-06）：單色（跟標題文字同色），只有裡面的記號是白色。
 * 安麗官方資源＝安麗標誌（方底、白色 A 與底線斜槓，杜杜龍提供的圖）；安麗品牌館＝eSpring 的 e（圓底、白色 e）。
 */
export function AmwayIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size * UI_SCALE} height={size * UI_SCALE} viewBox="0 0 900 900" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x="0" y="0" width="900" height="900" rx="150" fill={color} />
      <Path d="M398 153H503L647 597H543L519 503H385L361 597H259Z M451 252L495 422H409Z" fill="#fff" fillRule="evenodd" />
      <Path d="M205 710L725 673L717 690L181 751Z" fill="#fff" />
    </Svg>
  );
}

export function ESpringIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size * UI_SCALE} height={size * UI_SCALE} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx="12" cy="12" r="11.5" fill={color} />
      <Path d="M7.2 12H16.8A4.8 4.8 0 1 0 15.4 15.4" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
