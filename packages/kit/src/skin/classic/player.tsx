/** 播放器外框：下面一條黃色進度，頭是一隻小瓢蟲。 */
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { Ladybug } from "../../ui/ladybug";
import { Slider } from "../../ui/slider";
import type { PlayerFrameProps } from "../types.ts";

export default function Player({ children, progress, buffered, onSeek, controls, showControls, waiting }: PlayerFrameProps) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      {children}
      {waiting ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <Ladybug size={56} />
        </View>
      ) : null}
      {showControls ? (
        <View {...({ dataSet: { in: "fade" } } as object)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingBottom: 6 }}>
          <Slider value={progress} buffered={buffered} onChange={onSeek} label="播放進度" color={c.gold} thumb={<Ladybug size={26} />} onDark />
          {controls}
        </View>
      ) : null}
    </View>
  );
}
