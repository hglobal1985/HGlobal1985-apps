import { dye } from "../palette.ts";

/** 櫻花的桃紅，淺色的底帶一點點粉；晚上是深一點的莓紅。 */
export const SAKURA_COLORS = dye({
  main: { light: "#C23D6B", dark: "#C94A76" },
  sky: ["#5E1634", "#9B2450", "#B8426C"],
  hills: ["#7A2C4C", "#4A1230"],
  spark: "#FFD65C",
  files: true,
  plain: { main: "#B8325F", ink: "#5E1634", line: "#F3CDD9", back: "#FFF3F6", top: "mail-top.jpg" },
});
