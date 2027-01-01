import { dye } from "../palette.ts";

/** 康乃馨的玫瑰紅，底色是暖暖的奶油色。 */
export const CARNATION_COLORS = dye({
  main: { light: "#C03A5B", dark: "#C64E6C" },
  tone: "#C9683F",
  sky: ["#5A1730", "#94294A", "#C0617A"],
  hills: ["#7E2F48", "#4C1530"],
  spark: "#F3CB7E",
  files: true,
  plain: { main: "#B8365A", ink: "#5A1730", line: "#F2D2D0", back: "#FFF5EF", top: "mail-top.jpg" },
});
