/** 夏日海洋：七月的佈景。大白天的墾丁海邊，海豚在白色燈塔前跳躍。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { OCEAN_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { OceanNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "夏日海洋",
  slogan: "墾丁的白色燈塔，海豚一隻接一隻跳出水面，泡泡往上飄；按鈕像木琴。",
  colors: OCEAN_COLORS,
  nav: OceanNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，海豚為你跳一個", courseDone: "整門課都看完了，整片海都在為你鼓掌", emptyList: "這裡還沒有東西，先吹吹海風" },
  voice: "marimba",
  song: "0 4 7 12 9 7 4 7 2 5 9 14 11 7 5 2",
});
