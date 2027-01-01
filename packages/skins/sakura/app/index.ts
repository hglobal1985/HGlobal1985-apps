/** 櫻花春遊：三月的佈景。阿里山的櫻花隧道，紅色小火車開過來。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { SAKURA_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { SakuraNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "櫻花春遊",
  slogan: "阿里山的櫻花隧道：紅色小火車開過來，花瓣慢慢飄，按鈕像拇指琴。",
  colors: SAKURA_COLORS,
  nav: SakuraNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，花瓣為你飄下來", courseDone: "整門課都看完了，滿山的櫻花都開了", emptyList: "這裡還沒有東西，花苞正在等春天" },
  voice: "kalimba",
  song: "9 9 11 9 9 11 9 11 12 11 9 11 9 5",
});
