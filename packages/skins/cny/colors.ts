import { dye } from "../palette.ts";

/** 年街的朱紅：天空從深莓紫到燈籠的橘光，亮的地方是金色。底色帶一點暖米色，和十二月的莓果紅分得開。 */
export const CNY_COLORS = dye({
  main: { light: "#B5231C", dark: "#CF3D2E" },
  tone: "#4A1A10",
  light: { background: "#FBF5EE", surfaceMuted: "#F6EBDF", border: "#EBDCCB", track: "#EBDCCB" },
  dark: { background: "#190D0C", surface: "#261513", surfaceMuted: "#331D1A", border: "#543530", track: "#543530", bar: "#261513", tabBar: "#1E100E", navBar: "#861A16" },
  sky: ["#2A071E", "#7A1524", "#E9793A"],
  hills: ["#7A1D20", "#3A0B14"],
  files: true,
  plain: { main: "#B5231C", ink: "#4A1A10", line: "#EEDCCB", back: "#FAF1E6", top: "mail-top.jpg" },
});
