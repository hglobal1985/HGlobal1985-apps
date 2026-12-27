/** 分頁列：莓果紅、上緣積雪，選到的那一顆戴聖誕帽；左側欄（平板橫式、電腦）也是整條紅的，右邊一條拐杖糖。 */
import { useMemo } from "react";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { Nav, type NavDeco } from "../../../kit/src/skin/classic/nav.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { NavProps } from "../../../kit/src/skin/types.ts";
import { candyEdge, snowStrip } from "./marks.ts";
import { HAT } from "../pics.ts";

export function XmasNav(props: NavProps) {
  const { c, dark } = useTheme();
  const deco = useMemo((): NavDeco => ({ bar: snowStrip(dark), side: (top) => ({ backgroundColor: c.navBar, borderRightWidth: 0, ...candyEdge(dark, top) }), ink: c.navText, plain: true, pin: (k, place) => <Pic svg={HAT} w={27 * k} h={22 * k} x="hat" style={{ position: "absolute", top: (place === "side" ? -7 : -4) * k, left: place === "side" ? -4 * k : 1 + (k - 1) * 8 }} /> }), [c, dark]);
  return <Nav {...props} deco={deco} />;
}
