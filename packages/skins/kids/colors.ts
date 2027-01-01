import { dye } from "../palette.ts";

/** 天空的藍當主色，點綴彩虹的每一種顏色。 */
export const KIDS_COLORS = dye({
  main: { light: "#1F6FC4", dark: "#3A86D6" },
  sky: ["#0D3A72", "#1A5FAE", "#4D9BDC"],
  hills: ["#1E6E5A", "#10433C"],
  spark: "#FFD24A",
  files: true,
  plain: { main: "#1F6FC4", ink: "#123F74", line: "#C9DFF4", back: "#F1F8FF", top: "mail-top.jpg" },
});
