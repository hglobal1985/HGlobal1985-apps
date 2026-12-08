import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 專區標題列的品牌圖示（杜杜龍 2026-12-06）：跟標題文字同色。
 * 安麗官方資源＝安麗標誌（只有 A 與底線斜槓，沒有外框底色，形狀依杜杜龍提供的原圖描出）；安麗品牌館＝eSpring 標誌（圓底、白色杯形 e，依原圖描出）。
 */
export function AmwayIcon({ size = 24, color, outline, noScale }: { size?: number; color: string; /** 外框描邊色（縮圖上的白色小標記用，杜杜龍 2026-12-08）。 */ outline?: string; /** 不乘 UI_SCALE（固定大小的縮圖標記）。 */ noScale?: boolean }) {
  const px = noScale ? size : size * UI_SCALE;
  const st = outline ? { stroke: outline, strokeWidth: 18, strokeLinejoin: "round" as const } : {};
  return (
    <Svg width={px} height={px} viewBox="175 148 556 608" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M398 153H503L647 597H543L519 503H385L361 597H259Z M451 252L495 422H409Z" fill={color} fillRule="evenodd" {...st} />
      <Path d="M205 710L725 673L722 690L181 751Z" fill={color} {...st} />
    </Svg>
  );
}

export function ESpringIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size * UI_SCALE} height={size * UI_SCALE} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx="12" cy="12" r="11.5" fill={color} />
      <Ellipse cx="12.1" cy="9.5" rx="4.6" ry="1.6" stroke="#fff" strokeWidth="1.3" fill="none" />
      <Path d="M7.6 9.8L8.9 15.4C9.3 17.2 11.4 17.3 12.8 17.1C14.6 16.9 15.6 16.2 15.9 15.3" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
