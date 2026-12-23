import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ComponentProps } from "react";
import { Image } from "react-native";
import Svg, { Path, Rect, Text as SvgText } from "react-native-svg";
import { BRAND_ICONS, OFFICE_BADGES, centralIconUrl } from "@/lib/brand-icons";
import { useTheme } from "@/theme/theme";

const AMWAY_LEARN_HAT = require("../../assets/amway-learn-hat.png");

/**
 * 附件類型的圖示：有官方品牌圖形的（YouTube、Vimeo、Google 簡報／文件／試算表／表單／雲端硬碟、Notion、Canva、PDF、網頁）
 * 用官方圖形與品牌色；Office 用官方色字母方塊；iShare、Facebook、Instagram、微信用中央會員系統的圖示（讀不到改用通用圖示）；其餘（壓縮檔…）用通用圖示。
 */
export function BrandIcon({ type, fallback, size = 30, official, fitHeight }: { type: string; fallback: ComponentProps<typeof Ionicons>["name"]; size?: number; /** 附件用：YouTube 也畫官方紅色標誌（杜杜龍 2026-12-10）。 */ official?: boolean; /** 附件用（杜杜龍 2026-12-10）：size＝圖案「看得到的高度」，每種圖示高度一致、寬度隨比例（YouTube 較寬），不是外框一樣大。 */ fitHeight?: boolean }) {
  const { c, scheme } = useTheme();
  const [failed, setFailed] = useState<string>();
  const central = centralIconUrl(type);
  const brand = BRAND_ICONS[type];
  const badge = OFFICE_BADGES[type];
  // 安麗行動大學（杜杜龍 2026-12-11）：官方 Logo 的學士帽（拿掉「行動大學」文字），黑色圖形，深色模式改用文字色才看得到。
  if (type === "amway_learn")
    return <Image source={AMWAY_LEARN_HAT} style={{ width: size, height: size, tintColor: c.text }} resizeMode="contain" accessibilityElementsHidden />;
  // 中央會員系統的圖示（杜杜龍 2026-12-10）：圓角方塊；中央連不上時改用通用圖示。
  if (central && failed !== central)
    return <Image source={{ uri: central }} onError={() => setFailed(central)} style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }} accessibilityElementsHidden />;
  if (badge)
    return (
      <Svg width={size} height={size} viewBox={fitHeight ? "2 2 20 20" : "0 0 24 24"} accessibilityElementsHidden>
        <Rect x={2} y={2} width={20} height={20} rx={4} fill={badge.hex} />
        <SvgText x={12} y={17.5} fontSize={14} fontWeight="700" fill="#FFFFFF" textAnchor="middle">
          {badge.letter}
        </SvgText>
      </Svg>
    );
  // 附件的 YouTube＝官方紅色標誌＋白色三角形（杜杜龍 2026-12-10：「附件是 YouTube，icon 要使用它官方一樣的 logo」；深色模式三角形也是白的）。
  if (type === "youtube" && official && brand)
    return (
      // fitHeight：只取標誌本身的高度（y 3.545～20.455），寬度照比例放大。
      <Svg width={fitHeight ? Math.round((size * 24) / 16.91) : size} height={size} viewBox={fitHeight ? "0 3.545 24 16.91" : "0 0 24 24"} accessibilityElementsHidden>
        <Path d="M9.545 15.568V8.432L15.818 12z" fill="#FFFFFF" />
        <Path d={brand.path} fill={brand.hex} />
      </Svg>
    );
  // 其他地方的 YouTube 一律用章節列「播放」同款的綠色實心圓＋白色三角形（杜杜龍 2026-11-22：全網不再出現紅色 YouTube 標誌；附件例外，見上一行）。
  if (type === "youtube" || type === "ganjing") return <Ionicons name="play-circle" size={Math.round(size * 1.2)} color={c.accent} accessibilityElementsHidden />;
  if (!brand) return <Ionicons name={fallback} size={size} color={c.accent} />;
  // 黑色的品牌（Notion）在深色模式改用文字色，才看得到。
  const fill = brand.hex.toLowerCase() === "#000000" ? c.text : brand.hex;
  void scheme;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path d={brand.path} fill={fill} />
    </Svg>
  );
}
