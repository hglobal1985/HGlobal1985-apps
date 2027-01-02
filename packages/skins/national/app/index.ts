/** 雙十國慶：十月的佈景。總統府前的雙十牌樓，氣球和彩帶滿天。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { NATIONAL_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { NationalNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "雙十國慶",
  slogan: "總統府前的雙十牌樓，氣球往上飄、彩帶慢慢落；按鈕像鋼片琴。",
  colors: NATIONAL_COLORS,
  nav: NationalNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，放一顆氣球", courseDone: "整門課都看完了，為你放滿天的彩帶", emptyList: "這裡還沒有東西，先去看遊行" },
  voice: "bells",
  song: "0 4 7 7 9 7 4 0 5 9 12 11 9 7",
});
