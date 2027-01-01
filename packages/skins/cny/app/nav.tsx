/** 分頁列：朱紅、上緣一條金色回紋，選到的那一顆旁邊掛一盞小燈籠；左側欄（平板橫式、電腦）也是整條朱紅的。 */
import { useMemo } from "react";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { Nav, type NavDeco } from "../../../kit/src/skin/classic/nav.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { NavProps } from "../../../kit/src/skin/types.ts";
import { MINI_LAMP } from "../bits.ts";
import { fretStrip } from "./marks.ts";

export function CnyNav(props: NavProps) {
  const { c } = useTheme();
  const deco = useMemo((): NavDeco => ({ bar: fretStrip(), side: (top) => ({ backgroundColor: c.navBar, borderRightWidth: 0, ...fretStrip(`0 ${top}px`) }), ink: c.navText, plain: true, pin: (k, place) => <Pic svg={MINI_LAMP} w={15 * k} h={22 * k} x="csway" style={{ position: "absolute", top: (place === "side" ? -8 : -3) * k, left: place === "side" ? -5 * k : 2 + (k - 1) * 8 }} /> }), [c]);
  return <Nav {...props} deco={deco} />;
}
