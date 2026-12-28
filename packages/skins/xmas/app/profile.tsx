/** 個人頁：卡片背景是紅色夜空下的耶誕小鎮（和首頁那張同系列、另外畫的）、卡片最上面一串燈、頭像角落一枝冬青（不蓋住臉）。 */
import { View } from "react-native";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { ProfileView } from "../../../kit/src/skin/classic/profile.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { ProfileProps } from "../../../kit/src/skin/types.ts";
import { act, LIGHTS_H, lightStrip } from "./marks.ts";
import { CARD_TOWN, HOLLY } from "../pics.ts";

export default function Profile(p: ProfileProps) {
  const { dark } = useTheme();
  return <ProfileView {...p} back={<Pic svg={CARD_TOWN(dark)} w="100%" h="100%" />} top={<View {...act("blink")} aria-hidden style={[{ height: LIGHTS_H }, lightStrip()]} />} face={<Pic svg={HOLLY} w={34} h={22} x="wiggle" style={{ position: "absolute", top: -8, left: -10, "--r": "-24deg" }} />} />;
}
