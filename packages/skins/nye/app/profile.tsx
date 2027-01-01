/** 個人頁：卡片背景是亮著燈的台北（和首頁那張同系列、另外畫的），頭像角落一支仙女棒（不蓋住臉）。 */
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { ProfileView } from "../../../kit/src/skin/classic/profile.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { ProfileProps } from "../../../kit/src/skin/types.ts";
import { CARD_CITY, SPARKLER } from "../pics.ts";

export default function Profile(p: ProfileProps) {
  const { dark } = useTheme();
  return <ProfileView {...p} back={<Pic svg={CARD_CITY(dark)} w="100%" h="100%" />} face={<Pic svg={SPARKLER} w={32} h={32} x="nwig" style={{ position: "absolute", top: -14, left: -14, "--r": "-64deg" }} />} />;
}
