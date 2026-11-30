import { colors, type ColorScheme, type Palette } from "./tokens";

/** 農場主題只有一種配色，不跟手機的深色模式變（見 theme/tokens.ts）。 */
export function useTheme(): { scheme: ColorScheme; c: Palette } {
  return { scheme: "light", c: colors.light };
}
