/** 溫馨五月：五月的佈景。窗外一整片康乃馨花園，窗邊一束送給媽媽的花。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { CARNATION_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { CarnationNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "溫馨五月",
  slogan: "窗外一整片康乃馨，窗邊一束送給媽媽，旁邊一杯熱茶；按鈕像豎琴。",
  colors: CARNATION_COLORS,
  nav: CarnationNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，送你一朵康乃馨", courseDone: "整門課都看完了，把這份驕傲告訴媽媽", emptyList: "這裡還沒有東西，先喝杯茶" },
  voice: "harp",
  song: "7 4 5 7 12 7 5 4 2 4 5 9 7 4 2 0",
});
