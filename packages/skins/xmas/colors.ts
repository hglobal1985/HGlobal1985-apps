import { dye } from "../palette.ts";

/** 莓果紅配雪夜的藍：主色是紅的，底色、框線、字帶一點藍。 */
export const XMAS_COLORS = dye({
  main: { light: "#A31D28", dark: "#C8303B" },
  tone: "#17324A",
  light: { background: "#F2F6FA", surfaceMuted: "#E8EFF5", border: "#D6E0E9", track: "#D6E0E9" },
  dark: { background: "#0D141C", surface: "#17212B", surfaceMuted: "#212D39", border: "#324252", track: "#324252", bar: "#17212B", tabBar: "#121A23", navBar: "#7A1822" },
  sky: ["#0B1B30", "#1B4059", "#3A6E92"],
  hills: ["#7FA9C4", "#F4F9FD"],
  files: true,
  plain: { main: "#A31D28", ink: "#17324A", line: "#D3E0EA", back: "#EAF2F8", top: "mail-top.jpg" },
});
