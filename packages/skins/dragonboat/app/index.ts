/** 龍舟端午：六月的佈景。淡水河上的龍舟競渡，後面是淡江大橋和觀音山。共用的做法在 ../../scenic/。 */
import { makeScenic } from "../../scenic/app/make.tsx";
import { DRAGONBOAT_COLORS } from "../colors.ts";
import { SPEC } from "../spec.ts";
import { DragonboatNav } from "./nav.tsx";

export default makeScenic(SPEC, {
  name: "龍舟端午",
  slogan: "淡江大橋下的龍舟競渡，荷花開在岸邊，水波一閃一閃；按鈕像古箏。",
  colors: DRAGONBOAT_COLORS,
  nav: DragonboatNav,
  say: { watered: "今天澆過了", lessonDone: "這一堂看完了，奪標", courseDone: "整門課都看完了，冠軍就是你", emptyList: "這裡還沒有東西，先吃顆粽子" },
  voice: "zheng",
  song: "0 2 4 7 9 7 4 2 0 2 4 7 12 9 7 4",
});
