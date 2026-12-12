import Svg, { Path, Rect, Text as SvgText } from "react-native-svg";

/** LINE 的綠色標誌（自己畫的 SVG：綠底圓角方塊＋白色對話泡泡＋綠字 LINE）。Line儲存櫃相簿的縮圖用（杜杜龍 2026-12-12）。size 是實際像素。 */
export function LineLogo({ size = 96, radius = 0 }: { size?: number; radius?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={0} y={0} width={100} height={100} rx={radius} fill="#06C755" />
      <Path d="M50 20c-19.3 0-35 12.5-35 28 0 13.9 12.5 25.5 29.400 27.700 1.100 0.200 2.600 0.700 3 1.700 0.300 0.900 0.200 2.200 0.100 3.100l-0.500 3c-0.100 0.900-0.700 3.500 3 1.900s20.100-11.800 27.400-20.200C82.500 59.600 85 54 85 48c0-15.500-15.700-28-35-28z" fill="#fff" />
      <SvgText x={50} y={54.500} fontSize={15} fontWeight="900" fill="#06C755" textAnchor="middle" letterSpacing={0.5} fontFamily="Arial, Helvetica, sans-serif">LINE</SvgText>
    </Svg>
  );
}
