import { dye } from "../palette.ts";

/** 夏天夜裡的靛藍，按鈕是營火的橘。 */
export const CAMPING_COLORS = dye({
  main: { light: "#B8480F", dark: "#C25A22" },
  tone: "#2A3568",
  light: { navBar: "#1B1B4C" },
  dark: { navBar: "#262A5E" },
  sky: ["#0E1338", "#1B1B4C", "#3E3A78"],
  hills: ["#24305A", "#11183A"],
  spark: "#FFC857",
  files: true,
  plain: { main: "#B8480F", ink: "#1B1B4C", line: "#DCDCEC", back: "#F4F4FA", top: "mail-top.jpg" },
});
