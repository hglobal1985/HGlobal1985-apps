/** 圖示（網頁版）：直接畫 SVG。用法看 icon.tsx。 */
import { useTheme } from "../theme/theme.tsx";
import { iconBox, useIconMarkup } from "./icons/load.ts";
import type { IconProps } from "./icon-types.ts";

export function Icon({ name, size = 24, color, fixed, label }: IconProps) {
  const { c, sz } = useTheme();
  const markup = useIconMarkup(name);
  const px = fixed ? size : sz(size);
  const box = iconBox(name);
  return (
    <svg
      width={px}
      height={px}
      viewBox={`0 0 ${box} ${box}`}
      fill="currentColor"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ color: color ?? c.text, flex: "none", display: "block", position: "relative", zIndex: 0 /* 其他方塊都有層級，圖示沒有會被底色蓋住 */ }}
      dangerouslySetInnerHTML={{ __html: markup ?? "" }}
    />
  );
}
export type { IconName, IconProps } from "./icon-types.ts";
export { loadIcons } from "./icons/load.ts";
