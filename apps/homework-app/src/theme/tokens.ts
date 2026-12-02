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
  accent: "#4E9C34", // 花園綠按鈕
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

export const PALETTES: Record<ThemeId, Palette> = { ada: crayon };
export const colors: Record<ColorScheme, Palette> = { light: pixel, dark: pixel };
