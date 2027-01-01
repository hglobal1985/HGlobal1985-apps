/** 兒童節快樂：四月的佈景。彩虹下的遊樂園，小熊、小兔、小貓拿著氣球和風車。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { KIDS_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { KidsNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "兒童節快樂",
  slogan: "彩虹下的遊樂園：小熊、小兔、小貓拿著氣球和風車，摩天輪慢慢轉；按鈕像木琴。",
  colors: KIDS_COLORS,
  nav: KidsNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，送你一顆氣球", courseDone: "整門課都看完了，你是最棒的小孩", emptyList: "這裡還沒有東西，先去坐旋轉木馬" },
  voice: "marimba",
  song: "7 4 4 5 2 2 0 2 4 5 7 7 7",
});
