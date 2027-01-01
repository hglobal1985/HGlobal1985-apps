/** 楓紅時節：十一月的佈景。楓紅的山谷，溪邊一間冒著煙的小木屋。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { MAPLE_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { MapleNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "楓紅時節",
  slogan: "滿山的楓葉紅了，溪邊的小木屋冒著煙，葉子慢慢飄；按鈕像拇指琴。",
  colors: MAPLE_COLORS,
  nav: MapleNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，撿到一片最紅的楓葉", courseDone: "整門課都看完了，滿山的楓葉都為你紅了", emptyList: "這裡還沒有東西，先踩踩落葉" },
  voice: "kalimba",
  song: "4 7 9 7 4 2 0 2 4 7 12 9 7 4 2",
});
