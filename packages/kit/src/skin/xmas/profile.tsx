/** 個人頁：最上面一串燈、頭像角落一枝冬青（不蓋住臉）。 */
import { View } from "react-native";
import { ProfileView } from "../classic/profile.tsx";
import { Pic } from "../pic";
import type { ProfileProps } from "../types.ts";
import { act, LIGHTS_H, lightStrip } from "./marks.ts";
import { HOLLY } from "../../../../shared/src/skins/xmas-pics.ts";

export default function Profile(p: ProfileProps) {
  return <ProfileView {...p} top={<View {...act("blink")} aria-hidden style={[{ height: LIGHTS_H }, lightStrip()]} />} face={<Pic svg={HOLLY} w={34} h={22} x="wiggle" style={{ position: "absolute", top: -8, left: -10, "--r": "-24deg" }} />} />;
}
