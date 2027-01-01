import { dye } from "../palette.ts";

/** 楓葉的橘紅，底色是秋天陽光的米黃。 */
export const MAPLE_COLORS = dye({
  main: { light: "#B93A17", dark: "#C75430" },
  tone: "#B97A22",
  sky: ["#4E1808", "#8A2C10", "#C4642E"],
  hills: ["#7E3414", "#47190A"],
  spark: "#F6B73C",
  files: true,
  plain: { main: "#B0380F", ink: "#54200C", line: "#F0D6C2", back: "#FFF7EE", top: "mail-top.jpg" },
});
