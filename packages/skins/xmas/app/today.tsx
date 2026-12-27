/** 今天三件事：卡片上緣掛一串燈。 */
import { View } from "react-native";
import { TodayView } from "../../../kit/src/skin/classic/today.tsx";
import type { TodayProps } from "../../../kit/src/skin/types.ts";
import { act, LIGHTS_H, lightStrip } from "./marks.ts";

export default function Today(p: TodayProps) {
  return <TodayView {...p} top={<View {...act("blink")} aria-hidden style={[{ height: LIGHTS_H, marginHorizontal: -20, marginTop: -4 }, lightStrip()]} />} />;
}
