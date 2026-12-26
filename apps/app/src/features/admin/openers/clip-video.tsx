/** 只播一小段的小播放器（手機 App）。 */
import { useVideoPlayer, VideoView } from "expo-video";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import type { ClipVideoProps } from "./clip-video-types.ts";

export function ClipVideo({ src, from, auto, label, ratio = 16 / 9, tall = 420 }: ClipVideoProps) {
  const { c } = useTheme();
  const player = useVideoPlayer(src, (p) => {
    p.loop = true;
    p.currentTime = from;
    if (auto) p.play();
  });
  return (
    <View style={{ width: "100%", maxHeight: tall, aspectRatio: ratio, borderRadius: 16, overflow: "hidden", backgroundColor: c.ink }}>
      <VideoView player={player} accessibilityLabel={label} contentFit="contain" style={{ width: "100%", height: "100%" }} />
    </View>
  );
}
