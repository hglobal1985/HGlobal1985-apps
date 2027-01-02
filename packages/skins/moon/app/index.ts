/** 月圓中秋：九月的佈景。嫦娥奔月，下面是雲海和賞月的玉兔。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { MOON_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { MoonNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "月圓中秋",
  slogan: "嫦娥在大月亮前飛過，玉兔抬頭看，桂花慢慢飄；按鈕像笛子。",
  colors: MOON_COLORS,
  nav: MoonNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，月亮更圓了", courseDone: "整門課都看完了，圓圓滿滿", emptyList: "這裡還沒有東西，先吃塊月餅" },
  voice: "flute",
  song: "9 7 4 2 4 7 9 12 9 7 4 2 0 2 4",
});
