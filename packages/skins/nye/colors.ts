import { dye } from "../palette.ts";

/** 跨年夜的靛藍：天空從深藍到帶一點紫紅的晚霞，亮的地方是煙火的金色。 */
export const NYE_COLORS = dye({
  main: { light: "#2A2468", dark: "#5A4FC0" },
  sky: ["#0B0F36", "#2A2468", "#8A4A80"],
  hills: ["#3B2B6B", "#1A1445"],
  files: true,
  plain: { main: "#2A2468", ink: "#1E1A4D", line: "#D9D5EE", back: "#EFEDF8", top: "mail-top.jpg" },
});
