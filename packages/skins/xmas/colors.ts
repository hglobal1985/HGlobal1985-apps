import type { SkinColors } from "../colors.ts";

export const XMAS_LIGHT = { background: "#F2F6FA", surfaceMuted: "#E8EFF5", border: "#D6E0E9", track: "#D6E0E9", navBar: "#A31D28" } as const;
export const XMAS_DARK = { background: "#0D141C", surface: "#17212B", surfaceMuted: "#212D39", border: "#324252", track: "#324252", bar: "#17212B", tabBar: "#121A23", navBar: "#7A1822" } as const;
export const XMAS_COLORS: SkinColors = {
  light: XMAS_LIGHT,
  dark: XMAS_DARK,
  sky: ["#0B1B30", "#1B4059", "#3A6E92"],
  hills: ["#7FA9C4", "#F4F9FD"],
  spark: "#F5C842",
  files: true,
  plain: { main: "#A31D28", ink: "#17324A", line: "#D3E0EA", back: "#EAF2F8", top: "mail-top.jpg" },
};
