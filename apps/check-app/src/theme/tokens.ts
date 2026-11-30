/**
 * 繳作業系統的農場主題（杜杜龍 2026-11-30 同意列為「全站統一設計規範的例外」，只有繳作業系統使用）。
 * 做法：本檔蓋掉共用的 packages/ui/src/theme/tokens.ts 的「顏色」，其他（間距、圓角、字級…）照用共用的；
 * 共用元件（按鈕、卡片、上拉面板、底部選單…）因此自動換成農場配色，行動大學不受影響。
 * 農場只有一種配色（沒有深色版）。
 */
import { colors as shared, type ColorScheme, type Palette } from "../../../../packages/ui/src/theme/tokens";

export * from "../../../../packages/ui/src/theme/tokens";

const farm: Palette = {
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

export const colors: Record<ColorScheme, Palette> = { light: farm, dark: farm };
