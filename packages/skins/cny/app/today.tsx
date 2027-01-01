/** 今天三件事：卡片上緣掛一串小燈籠和春聯。 */
import { View } from "react-native";
import { TodayView } from "../../../kit/src/skin/classic/today.tsx";
import type { TodayProps } from "../../../kit/src/skin/types.ts";
import { LAMPS_H, lampStrip } from "./marks.ts";

export default function Today(p: TodayProps) {
  return <TodayView {...p} top={<View aria-hidden style={[{ height: LAMPS_H, marginHorizontal: -20, marginTop: -4 }, lampStrip()]} />} />;
}
