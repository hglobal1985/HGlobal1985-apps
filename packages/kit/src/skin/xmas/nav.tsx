/** 分頁列：莓果紅、上緣積雪，選到的那一顆戴聖誕帽；左側欄（平板橫式、電腦）也是整條紅的，右邊一條拐杖糖。 */
import { useMemo } from "react";
import { useTheme } from "../../theme/theme.tsx";
import { Nav, type NavDeco } from "../classic/nav.tsx";
import { Pic } from "../pic";
import type { NavProps } from "../types.ts";
import { candyEdge, snowStrip } from "./marks.ts";
import { HAT } from "../../../../shared/src/skins/xmas-pics.ts";

export function XmasNav(props: NavProps) {
  const { c, dark } = useTheme();
  const deco = useMemo((): NavDeco => ({ bar: snowStrip(dark), side: (top) => ({ backgroundColor: c.navBar, borderRightWidth: 0, ...candyEdge(dark, top) }), ink: c.navText, plain: true, pin: <Pic svg={HAT} w={27} h={22} x="hat" style={{ position: "absolute", top: -4, left: 1 }} /> }), [c, dark]);
  return <Nav {...props} deco={deco} />;
}
