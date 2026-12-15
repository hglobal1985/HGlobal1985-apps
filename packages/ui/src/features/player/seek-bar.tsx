import { useRef, useState } from "react";
import { pageZoom } from "@/lib/page-zoom";
import { PanResponder, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";

/**
 * 時間軸細條：點一下跳到該位置，手指按住左右拖曳可連續調整（觸控區高 48px、圓點直徑 26，手指好抓）。
 * value、max 單位相同（秒）；放開手指才真正跳轉。
 */
export function SeekBar({ value, max, onSeek, onTouch, dark, youtube }: { value: number; max: number; onSeek: (v: number) => void; onTouch?: () => void; /** 黑色半透明底（全螢幕疊在影片上）用：軌道與圓點改白色系。 */ dark?: boolean; /** YouTube 樣式（杜杜龍 2026-12-15，播放控制列用）：3px 細線、紅色已播放與紅色小圓點，拖曳時變粗變大；觸控範圍仍有 24px 高。 */ youtube?: boolean }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const geo = useRef({ left: 0, width: 1, max: 1 });
  geo.current.width = width;
  geo.current.max = max;
  const frac = (pageX: number) => Math.min(1, Math.max(0, (pageX - geo.current.left) / pageZoom() / geo.current.width));
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        onTouchRef.current?.();
        geo.current.left = e.nativeEvent.pageX - e.nativeEvent.locationX;
        setDrag(frac(e.nativeEvent.pageX) * geo.current.max);
      },
      onPanResponderMove: (e) => setDrag(frac(e.nativeEvent.pageX) * geo.current.max),
      onPanResponderRelease: (e) => {
        onSeekRef.current(frac(e.nativeEvent.pageX) * geo.current.max);
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;
  const onTouchRef = useRef(onTouch);
  onTouchRef.current = onTouch;
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const shown = drag ?? value;
  const pct = max > 0 ? Math.min(1, Math.max(0, shown / max)) : 0;
  if (youtube)
    return (
      <View style={styles.ytTouch} onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))} accessibilityRole="adjustable" accessibilityLabel="播放進度" {...responder.panHandlers}>
        <View style={[styles.ytTrack, drag !== null && styles.ytTrackOn]}>
          <View style={[styles.ytFill, { width: `${pct * 100}%` }]} />
        </View>
        <View style={[styles.ytThumb, drag !== null && styles.ytThumbOn, { left: `${pct * 100}%` }]} />
      </View>
    );
  return (
    <View style={styles.touch} onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))} accessibilityRole="adjustable" accessibilityLabel="播放進度" {...responder.panHandlers}>
      <View style={[styles.track, { backgroundColor: dark ? "rgba(255,255,255,0.35)" : c.border }]}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: dark ? "#fff" : c.accent }]} />
      </View>
      <View style={[styles.thumb, { left: `${pct * 100}%`, backgroundColor: dark ? "#fff" : c.accent, borderColor: dark ? "rgba(0,0,0,0.6)" : c.surface }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 48, justifyContent: "center", marginHorizontal: 13 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  thumb: { position: "absolute", width: 26, height: 26, borderRadius: 13, marginLeft: -13, borderWidth: 3 },
  ytTouch: { height: 24, justifyContent: "center" },
  ytTrack: { height: 3, backgroundColor: "rgba(255,255,255,0.3)" },
  ytTrackOn: { height: 5 },
  ytFill: { height: "100%", backgroundColor: "#ff0033" },
  ytThumb: { position: "absolute", width: 13, height: 13, borderRadius: 6.5, marginLeft: -6.5, backgroundColor: "#ff0033" },
  ytThumbOn: { width: 19, height: 19, borderRadius: 9.5, marginLeft: -9.5 },
});
