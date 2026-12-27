/** 個人頁：最上面一串燈、頭像角落一枝冬青（不蓋住臉）。 */
import { View } from "react-native";
import { ProfileView } from "../../../kit/src/skin/classic/profile.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { ProfileProps } from "../../../kit/src/skin/types.ts";
import { act, LIGHTS_H, lightStrip } from "./marks.ts";
import { HOLLY } from "../pics.ts";

export default function Profile(p: ProfileProps) {
  return <ProfileView {...p} top={<View {...act("blink")} aria-hidden style={[{ height: LIGHTS_H }, lightStrip()]} />} face={<Pic svg={HOLLY} w={34} h={22} x="wiggle" style={{ position: "absolute", top: -8, left: -10, "--r": "-24deg" }} />} />;
}
