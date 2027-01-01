import { dye } from "../palette.ts";

/** 大海的藍，底色帶一點點水色，重點是珊瑚的橘紅。 */
export const OCEAN_COLORS = dye({
  main: { light: "#0B6FA4", dark: "#1F86B8" },
  sky: ["#04385C", "#0A5C8C", "#2F94BC"],
  hills: ["#0B5C7E", "#073A58"],
  spark: "#FFD166",
  files: true,
  plain: { main: "#0B6FA4", ink: "#073A5C", line: "#C4E2EE", back: "#EEF8FB", top: "mail-top.jpg" },
});
