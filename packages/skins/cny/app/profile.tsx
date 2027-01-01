/** 個人頁：卡片背景是亮著燈的年街和三隻小羊（和首頁那張同系列、另外畫的），頭像角落一盞小燈籠（不蓋住臉）。 */
import { View } from "react-native";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { ProfileView } from "../../../kit/src/skin/classic/profile.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { ProfileProps } from "../../../kit/src/skin/types.ts";
import { MINI_LAMP } from "../bits.ts";
import { CARD_STREET } from "../pics.ts";
import { FILL, paper } from "./marks.ts";

/** 圖自己會對齊右下角、蓋滿卡片。 */
const BACK = [false, true].map((dark) => paper(CARD_STREET(dark)));
export default function Profile(p: ProfileProps) {
  const { dark } = useTheme();
  return <ProfileView {...p} back={<View aria-hidden style={[FILL, { pointerEvents: "none" }, BACK[dark ? 1 : 0]]} />} face={<Pic svg={MINI_LAMP} w={21} h={31} x="csway" style={{ position: "absolute", top: -12, left: -12 }} />} />;
}
