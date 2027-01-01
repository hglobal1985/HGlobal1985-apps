import { dye } from "../palette.ts";

/** 國慶的紅，點綴藍和金。 */
export const NATIONAL_COLORS = dye({
  main: { light: "#BE1B30", dark: "#CC3346" },
  tone: "#2A4C8C",
  sky: ["#4E0A18", "#8E1426", "#C23A4A"],
  hills: ["#7A1424", "#430813"],
  spark: "#FFD24A",
  files: true,
  plain: { main: "#BE1B30", ink: "#5A0E1C", line: "#F2CDD2", back: "#FFF5F5", top: "mail-top.jpg" },
});
