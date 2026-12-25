/** 滑桿：播放進度、音量、字體大小。按左右鍵也能調。value 是 0～1。 */
import { useRef, useState, type ReactNode } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import { useTheme } from "../theme/theme.tsx";

export type SliderProps = { value: number; onChange: (v: number) => void; /** 手指還在拖的時候（邊拖邊預覽）。 */ onDrag?: (v: number) => void; label: string; /** 念給看不到畫面的人聽，例如「3 分 20 秒」。 */ valueText?: string; buffered?: number; color?: string; thumb?: ReactNode; step?: number; onDark?: boolean };
export function Slider({ value, onChange, onDrag, label, valueText, buffered, color, thumb, step = 0.05, onDark }: SliderProps) {
  const { c, sz } = useTheme();
  const [drag, setDrag] = useState<number | null>(null);
  const width = useRef(1);
  const live = useRef({ onChange, onDrag, start: 0, now: 0 });
  live.current.onChange = onChange;
  live.current.onDrag = onDrag;
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const v = Math.min(1, Math.max(0, e.nativeEvent.locationX / width.current));
        live.current.start = live.current.now = v;
        setDrag(v);
        live.current.onDrag?.(v);
      },
      onPanResponderMove: (_, g) => {
        const v = Math.min(1, Math.max(0, live.current.start + g.dx / width.current));
        live.current.now = v;
        setDrag(v);
        live.current.onDrag?.(v);
      },
      onPanResponderRelease: () => {
        setDrag(null);
        live.current.onChange(live.current.now);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;
  const v = Math.min(1, Math.max(0, drag ?? value));
  const knob = sz(22);
  const key = (e: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
    const by = e.nativeEvent.key === "ArrowRight" || e.nativeEvent.key === "ArrowUp" ? step : e.nativeEvent.key === "ArrowLeft" || e.nativeEvent.key === "ArrowDown" ? -step : 0;
    if (!by) return;
    e.preventDefault?.();
    onChange(Math.min(1, Math.max(0, value + by)));
  };
  return (
    <View
      {...pan.panHandlers}
      {...({ onKeyDown: key, tabIndex: 0 } as object)}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      aria-valuetext={valueText}
      onLayout={(e: LayoutChangeEvent) => (width.current = Math.max(1, e.nativeEvent.layout.width))}
      style={[{ height: sz(40), justifyContent: "center" }, { touchAction: "none", cursor: "pointer" } as object]}
    >
      <View style={{ pointerEvents: "none", height: 6, borderRadius: 6, overflow: "hidden", backgroundColor: onDark ? "rgba(255,255,255,0.28)" : c.track }}>
        {buffered ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(1, buffered) * 100}%`, backgroundColor: onDark ? "rgba(255,255,255,0.35)" : c.border }} /> : null}
        <View style={{ width: `${v * 100}%`, height: "100%", backgroundColor: color ?? c.accent }} />
      </View>
      <View style={{ pointerEvents: "none", position: "absolute", left: `${v * 100}%`, marginLeft: -knob / 2, width: knob, height: knob, alignItems: "center", justifyContent: "center" }}>{thumb ?? <View style={{ width: knob, height: knob, borderRadius: knob, backgroundColor: c.surface, borderWidth: 4, borderColor: color ?? c.accent }} />}</View>
    </View>
  );
}
