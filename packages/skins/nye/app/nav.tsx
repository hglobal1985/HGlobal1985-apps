/** 分頁列：靛藍、上緣撒金粉，選到的那一顆旁邊一閃一閃；左側欄（平板橫式、電腦）也是整條靛藍的。 */
import { useMemo } from "react";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { Nav, type NavDeco } from "../../../kit/src/skin/classic/nav.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { NavProps } from "../../../kit/src/skin/types.ts";
import { SPARK } from "../pics.ts";
import { glitterStrip } from "./marks.ts";

export function NyeNav(props: NavProps) {
  const { c } = useTheme();
  const deco = useMemo((): NavDeco => ({ bar: glitterStrip(), side: (top) => ({ backgroundColor: c.navBar, borderRightWidth: 0, ...glitterStrip(`0 ${top}px`) }), ink: c.navText, plain: true, pin: (k, place) => <Pic svg={SPARK} w={20 * k} h={20 * k} x="npin" style={{ position: "absolute", top: (place === "side" ? -7 : -3) * k, left: place === "side" ? -6 * k : 1 + (k - 1) * 8, color: "#FFF3C9" }} /> }), [c]);
  return <Nav {...props} deco={deco} />;
}
