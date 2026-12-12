import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { unstable_createElement } from "react-native-web";
import { ControlsBar } from "@/features/player/controls-bar";
import { nextRate } from "@/features/player/time-format";
import { BlurredContain, STAGE_VIDEO_FIT, StageFrame, useStageMax } from "@/ui/stage-frame";
import { registerFileToggle, reportFileState, stopFile, type FilePlayItem } from "./store";

/**
 * 附件影音在課程頁「上方封面處」原地播放（網頁版；App 版見 file-stage-player.tsx）。
 * 外框＝課程頁同一個舞台 StageFrame（高度不變）；影片維持原始比例（STAGE_VIDEO_FIT）；音檔畫面放課程封面（模糊襯底）。
 * 下方是全站共用的播放控制列 ControlsBar；右上 ✕＝停止並回到封面。
 */
export function FileStagePlayer({ item, cover }: { item: FilePlayItem; cover?: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const max = useStageMax();
  const [s, setS] = useState({ playing: false, loading: true, position: 0, total: 0, rate: 1 });
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const sync = () => setS({ playing: !v.paused && !v.ended, loading: v.readyState < 3 && !v.paused, position: v.currentTime, total: Number.isFinite(v.duration) ? v.duration : 0, rate: v.playbackRate });
    const evs = ["play", "pause", "timeupdate", "durationchange", "loadedmetadata", "waiting", "playing", "ratechange", "ended", "canplay"];
    evs.forEach((e) => v.addEventListener(e, sync));
    v.play().catch(() => sync());
    return () => {
      evs.forEach((e) => v.removeEventListener(e, sync));
      v.pause();
    };
  }, [item.uri]);
  const v = () => ref.current;
  useEffect(() => reportFileState(s.playing, s.loading), [s.playing, s.loading]);
  useEffect(() => (registerFileToggle(() => (v()?.paused ? void v()?.play() : v()?.pause())), () => registerFileToggle(null)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View>
      <StageFrame>
        {item.media === "audio" && cover ? <BlurredContain uri={cover} label="音檔封面" /> : null}
        {unstable_createElement("video", {
          ref,
          src: item.uri,
          playsInline: true,
          onClick: () => (v()?.paused ? v()?.play() : v()?.pause()),
          style: item.media === "audio" ? { position: "absolute", width: 1, height: 1, opacity: 0 } : { width: "100%", height: "100%", objectFit: STAGE_VIDEO_FIT, backgroundColor: "#000" },
        })}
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
        onToggle={() => (v()?.paused ? v()?.play() : v()?.pause())}
        onSeek={(sec) => {
          const el = v();
          if (el) el.currentTime = sec;
        }}
        onRate={() => {
          const el = v();
          if (el) el.playbackRate = nextRate(el.playbackRate);
        }}
        onSkip={(d) => {
          const el = v();
          if (el) el.currentTime = Math.min(el.duration || 0, Math.max(0, el.currentTime + d));
        }}
        onFullscreen={item.media === "video" ? () => void v()?.requestFullscreen?.().catch(() => undefined) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", top: 8, right: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
});
