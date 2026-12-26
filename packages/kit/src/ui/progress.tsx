/** 進度：環形 `<ProgressRing value={0.4} />`、長條 `<ProgressBar value={0.4} />`。value 是 0～1。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Circle, Svg } from "./svg";

const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
export function ProgressRing({ value, size = 52, stroke = 5, color, track, children, label }: { value: number; size?: number; stroke?: number; color?: string; /** 還沒走到的那一段；沒給就是佈景的底色。 */ track?: string; /** 中間放的東西（播放三角形、打勾）。 */ children?: ReactNode; label?: string }) {
  const { c, sz } = useTheme();
  const v = clamp(value);
  const px = sz(size);
  const r = (px - stroke) / 2;
  const round = 2 * Math.PI * r;
  return (
    <View role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100} style={{ width: px, height: px, alignItems: "center", justifyContent: "center" }}>
      <Svg width={px} height={px} style={{ position: "absolute" } as object}>
        <Circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke={track ?? c.track} strokeWidth={stroke} />
        {v > 0 ? <Circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke={color ?? c.accent} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${round * v} ${round}`} transform={`rotate(-90 ${px / 2} ${px / 2})`} /> : null}
      </Svg>
      {children}
    </View>
  );
}
export function ProgressBar({ value, height = 8, color, label }: { value: number; height?: number; color?: string; label?: string }) {
  const { c, sz } = useTheme();
  const v = clamp(value);
  return (
    <View role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100} style={{ height: sz(height), borderRadius: 5, backgroundColor: c.track, overflow: "hidden", alignSelf: "stretch" }}>
      <View style={[{ width: `${v * 100}%`, height: "100%", borderRadius: 5, backgroundColor: color ?? c.accent }, { transitionProperty: "width", transitionDuration: "360ms" } as object]} />
    </View>
  );
}
