/** 爸爸節快樂：八月的佈景。和爸爸去露營：帳篷、營火、滿天星星。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { CAMPING_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { CampingNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "爸爸節快樂",
  slogan: "和爸爸去露營：帳篷亮著、營火劈啪響，流星偶爾劃過；按鈕像鋼片琴。",
  colors: CAMPING_COLORS,
  nav: CampingNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，流星為你劃過", courseDone: "整門課都看完了，爸爸一定很驕傲", emptyList: "這裡還沒有東西，先看看星星" },
  voice: "bells",
  song: "4 4 5 7 7 5 4 2 0 0 2 4 4 2 2",
});
