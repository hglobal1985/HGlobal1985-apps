import { useFarmTheme } from "../farm/themes";
import { PALETTES, type ColorScheme, type Palette } from "./tokens";

/** 繳作業系統沒有深色版；顏色跟著目前選的畫面風格走（見 farm/themes.ts）。 */
export function useTheme(): { scheme: ColorScheme; c: Palette } {
  return { scheme: "light", c: PALETTES[useFarmTheme()] };
}
