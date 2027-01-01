import { dye } from "../palette.ts";

/** 河水的藍綠色當主選單和按鈕，龍舟的紅和荷花的粉是點綴。 */
export const DRAGONBOAT_COLORS = dye({
  main: { light: "#0E6A96", dark: "#2483AE" },
  sky: ["#06324C", "#0C587E", "#3B93B4"],
  hills: ["#1B5E6A", "#0A3647"],
  spark: "#FFCF4A",
  files: true,
  plain: { main: "#0E6A96", ink: "#083650", line: "#C6E0EA", back: "#EFF8FA", top: "mail-top.jpg" },
});
