import { dye } from "../palette.ts";

/** 月夜的紫，亮的地方是月亮的金。 */
export const MOON_COLORS = dye({
  main: { light: "#6B3FA0", dark: "#8257BC" },
  light: { navBar: "#2B1B6B" },
  dark: { navBar: "#3A2A80" },
  sky: ["#1A0F45", "#2B1B6B", "#5B3E9C"],
  hills: ["#3E2B80", "#1E1450"],
  spark: "#FFD98A",
  files: true,
  plain: { main: "#6B3FA0", ink: "#2B1B6B", line: "#DDD2EE", back: "#F7F3FC", top: "mail-top.jpg" },
});
