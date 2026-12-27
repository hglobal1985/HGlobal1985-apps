/** 主選單：下面那一排和左邊那一整條都是那一款的底色（navBar），字是白的。 */
import { useMemo } from "react";
import { Nav, type NavDeco } from "../../../kit/src/skin/classic/nav.tsx";
import type { NavProps } from "../../../kit/src/skin/types.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";

export function AutoNav(props: NavProps) {
  const { c } = useTheme();
  const deco = useMemo((): NavDeco => ({ side: () => ({ backgroundColor: c.navBar, borderRightWidth: 0 }), ink: c.navText, plain: true }), [c]);
  return <Nav {...props} deco={deco} />;
}
