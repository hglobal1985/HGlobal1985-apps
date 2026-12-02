/**
 * 繳作業系統的畫面風格配色（杜杜龍 2026-11-30 同意列為「全站統一設計規範的例外」，只有繳作業系統使用；2026-12-01 起有多款風格可切換）。
 * 做法：本檔蓋掉共用的 packages/ui/src/theme/tokens.ts 的「顏色」，其他（間距、圓角、字級…）照用共用的；
 * 共用元件（按鈕、卡片、上拉面板、底部選單…）因此自動換成各風格的配色，行動大學不受影響。
 * 風格清單在 farm/themes.ts；每種風格只有一種配色（沒有深色版）。
 */
import { colors as shared, type ColorScheme, type Palette } from "../../../../packages/ui/src/theme/tokens";
import type { ThemeId } from "../farm/themes";

export * from "../../../../packages/ui/src/theme/tokens";

const pixel: Palette = {
  ...shared.light,
  background: "#9ED67E", // 草地
  surface: "#FDF0C8", // 奶油色面板
  surfaceMuted: "#F2DFA6",
  border: "#7A4A2A", // 深木頭
  text: "#4A2C14",
  textMuted: "#6E4F30",
  textOnAccent: "#FFFFFF",
  accent: "#4E9C34", // 農場綠按鈕
  accentSoft: "#E4F2CC",
  accentText: "#2F6E1F",
  warning: "#A8590C",
  warningSoft: "#FFE8B8",
  danger: "#B3261E",
  dangerSoft: "#FBDAD2",
  success: "#2F7A22",
  successSoft: "#DDF0C8",
  tabBar: "#7A4A2A",
  navBar: "#7A4A2A", // 底部選單＝木板
  navPill: "#F2B830",
  navPillText: "#4A2C14",
};

/** 花園手帳：牛皮紙桌面、奶油紙卡、玫瑰粉重點色。 */
const garden: Palette = {
  ...shared.light,
  background: "#C9A574", // 牛皮紙
  surface: "#FFF6E0", // 紙卡
  surfaceMuted: "#F3E3BE",
  border: "#A9854F",
  text: "#5A3D22",
  textMuted: "#8A6A44",
  textOnAccent: "#FFFFFF",
  accent: "#E0527A", // 玫瑰粉
  accentSoft: "#FBE0E8",
  accentText: "#B03A62",
  warning: "#A8590C",
  warningSoft: "#FFE8B8",
  danger: "#B3261E",
  dangerSoft: "#FBDAD2",
  success: "#3F7A2A",
  successSoft: "#E1F0CC",
  tabBar: "#A9854F",
  navBar: "#A9854F", // 底部選單＝厚紙板
  navPill: "#FFF6E0",
  navPillText: "#5A3D22",
};

/** 水彩藍天：淡藍水彩紙桌面、白色紙卡、天藍重點色。 */
const ocean: Palette = {
  ...shared.light,
  background: "#BCD6E6",
  surface: "#F8FCFF",
  surfaceMuted: "#E0ECF5",
  border: "#6A96B0",
  text: "#2D4559",
  textMuted: "#587286",
  textOnAccent: "#FFFFFF",
  accent: "#3B8FC2",
  accentSoft: "#DCECF7",
  accentText: "#27688F",
  warning: "#A8590C",
  warningSoft: "#FFE8B8",
  danger: "#B3261E",
  dangerSoft: "#FBDAD2",
  success: "#2F7A52",
  successSoft: "#D6EFE2",
  tabBar: "#6A96B0",
  navBar: "#6A96B0",
  navPill: "#F8FCFF",
  navPillText: "#2D4559",
};

/** 蠟筆塗鴉：奶油色作業簿紙、深紫墨線、粉紅重點色；底部選單用深紫（白色圖示才看得清楚）。 */
const crayon: Palette = {
  ...shared.light,
  background: "#FFF9E0",
  surface: "#FFFDF0",
  surfaceMuted: "#FFF2B8",
  border: "#4A3A5A",
  text: "#4A3A5A",
  textMuted: "#7A6A8A",
  textOnAccent: "#FFFFFF",
  accent: "#FF6F91",
  accentSoft: "#FFE0E8",
  accentText: "#B8345A",
  warning: "#A8590C",
  warningSoft: "#FFE8B8",
  danger: "#C8261C",
  dangerSoft: "#FFD8D2",
  success: "#2A8A38",
  successSoft: "#D6F2D2",
  tabBar: "#4A3A5A",
  navBar: "#4A3A5A",
  navPill: "#FFD23F",
  navPillText: "#4A3A5A",
};

export const PALETTES: Record<ThemeId, Palette> = { pixel, garden, ocean, crayon, ada: crayon };
export const colors: Record<ColorScheme, Palette> = { light: pixel, dark: pixel };
