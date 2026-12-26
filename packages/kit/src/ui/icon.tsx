/** 圖示：`<Icon name="search" size={24} color={c.accent} />`。名稱打錯，型別檢查就會說。 */
import { SvgXml } from "react-native-svg";
import { useTheme } from "../theme/theme.tsx";
import { iconBox, useIconMarkup } from "./icons/load.ts";
import type { IconProps } from "./icon-types.ts";

export function Icon({ name, size = 24, color, fixed, label }: IconProps) {
  const { c, sz } = useTheme();
  const markup = useIconMarkup(name);
  const px = fixed ? size : sz(size);
  const box = iconBox(name);
  const ink = color ?? c.text;
  return <SvgXml xml={`<svg viewBox="0 0 ${box} ${box}" fill="${ink}">${(markup ?? "").replaceAll("currentColor", ink)}</svg>`} width={px} height={px} accessible={!!label} accessibilityLabel={label} />;
}
export type { IconName, IconProps } from "./icon-types.ts";
export { loadIcons } from "./icons/load.ts";
