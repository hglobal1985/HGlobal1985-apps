import Ionicons from "@expo/vector-icons/Ionicons";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ControlsBar } from "@/features/player/controls-bar";
import { nextRate } from "@/features/player/time-format";
import { BlurredContain, STAGE_VIDEO_FIT, StageFrame, useStageMax } from "@/ui/stage-frame";
import { registerFileToggle, reportFileState, stopFile, type FilePlayItem } from "./store";

/** 附件影音在課程頁「上方封面處」原地播放（iOS／Android App 版，expo-video；網頁版見 file-stage-player.web.tsx，規則相同）。 */
export function FileStagePlayer({ item, cover }: { item: FilePlayItem; cover?: string }) {
  const view = useRef<VideoView>(null);
  const max = useStageMax();
  const [s, setS] = useState({ playing: false, loading: true, position: 0, total: 0, rate: 1 });
  const player = useVideoPlayer(item.uri, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.5;
    p.play();
  });
  const sync = () => setS({ playing: player.playing, loading: player.status === "loading", position: player.currentTime, total: player.duration || 0, rate: player.playbackRate });
  useEventListener(player, "statusChange", sync);
  useEventListener(player, "playingChange", sync);
  useEventListener(player, "timeUpdate", sync);
  useEventListener(player, "playbackRateChange", sync);
  useEffect(() => reportFileState(s.playing, s.loading), [s.playing, s.loading]);
  useEffect(() => (registerFileToggle(() => (player.playing ? player.pause() : player.play())), () => registerFileToggle(null)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View>
      <StageFrame>
        {item.media === "audio" && cover ? <BlurredContain uri={cover} label="音檔封面" /> : null}
        <VideoView ref={view} player={player} style={item.media === "audio" ? { width: 1, height: 1, opacity: 0, position: "absolute" } : StyleSheet.absoluteFill} nativeControls={false} contentFit={STAGE_VIDEO_FIT} />
        <Pressable accessibilityRole="button" accessibilityLabel="停止播放，回到封面" onPress={stopFile} hitSlop={6} style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}>
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </StageFrame>
      <ControlsBar
        maxWidth={max}
        playing={s.playing}
        loading={s.loading}
        position={s.position}
        total={s.total}
        rate={s.rate}
        onToggle={() => (player.playing ? player.pause() : player.play())}
        onSeek={(sec) => (player.currentTime = sec)}
        onRate={() => (player.playbackRate = nextRate(player.playbackRate))}
        onSkip={(d) => player.seekBy(d)}
        onFullscreen={item.media === "video" ? () => void view.current?.enterFullscreen() : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", top: 8, right: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
});
