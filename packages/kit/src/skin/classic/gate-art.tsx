/**
 * 大門的畫：磚牆、石拱、兩扇綠門、葉子徽章、兩盞燈（樣品 2026-12-25 定稿）。全部是向量圖，放多大都清楚。
 * open＝按了登入：兩扇門往兩邊打開。換頁不等它，網路多快就多快走。
 */
import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Svg } from "../../ui/svg";

/** 畫裡的顏色（磚、石頭、黃銅）：是圖，不是介面，所以不放進顏色表。 */
const DAY = { joint: "#E6D8BA", brick: ["#FBF3E0", "#F6ECD4", "#FDF7E9", "#F3E7CC"], stone: ["#F2E7CF", "#E9DCC0"], edge: "#D6C6A4", glow: 0.28, shade: 0.25 };
const NIGHT = { joint: "#1F1B15", brick: ["#3A342A", "#352F26", "#3E382D", "#332D24"], stone: ["#554C3D", "#4B4335"], edge: "#2A251D", glow: 0.5, shade: 0.45 };
/** 門的位置和大小（畫布高 844，正中間在 195）。 */
const DX = 77;
const DY = 190;
const R = 118;

/** 看起來隨意、但每次都一樣的磚色。 */
const pick = (r: number, c: number): number => {
  const n = Math.sin(r * 127.1 + c * 311.7) * 43758.5453;
  return Math.floor((n - Math.floor(n)) * 4);
};
function bricks(left: number, right: number): string[] {
  const out = ["", "", "", ""];
  for (let r = 0; r < 27; r++)
    for (let c = Math.floor(left / 66) - 1; c * 66 < right; c++) {
      const x = c * 66 + (r % 2 ? 33 : 0) + 1.5;
      out[pick(r, c)] += `M${x + 4} ${r * 32 + 1.5}h55q4 0 4 4v21q0 4-4 4h-55q-4 0-4-4v-21q0-4 4-4z`;
    }
  return out;
}
/** 沿著拱門一圈的石頭。 */
const STONES = Array.from({ length: 24 }, (_, i) => {
  const d = (i / 23) * (332 * 2 + Math.PI * R);
  if (d < 332) return { x: DX, y: DY + 450 - d, turn: 0, side: -1 };
  if (d < 332 + Math.PI * R) {
    const a = Math.PI - (d - 332) / R;
    return { x: 195 + Math.cos(a) * R, y: DY + R - Math.sin(a) * R, turn: 90 - (a * 180) / Math.PI, side: 0 };
  }
  return { x: DX + 236, y: DY + R + (d - 332 - Math.PI * R), turn: 0, side: 1 };
});
const moves = (style: object) => ({ style }) as object;

export function GateArt({ width, height, open, night, over }: { width: number; height: number; open: boolean; /** 固定晚上的樣子（別款佈景用）。 */ night?: boolean; /** 別款佈景加在最上面的裝飾（向量圖，畫布同一張）。 */ over?: ReactNode }) {
  const theme = useTheme();
  const dark = night ?? theme.dark;
  const k = dark ? NIGHT : DAY;
  // 畫布高度固定、寬度跟著螢幕：平板和電腦只是兩邊多砌幾塊磚，門不會變形，也不會大到看不出是門。
  const w = Math.max(390, (844 * width) / Math.max(1, height));
  const left = 195 - w / 2;
  const wall = useMemo(() => bricks(left, left + w), [left, w]);
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden", pointerEvents: "none" }}>
      <Svg width="100%" height="100%" viewBox={`${left} 0 ${w} 844`} preserveAspectRatio="xMidYMin slice" aria-hidden>
        <Defs>
          <LinearGradient id="g-wall" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={dark ? 0.05 : 0.35} />
            <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="1" stopColor={dark ? "#000000" : "#8A6F3A"} stopOpacity={k.shade} />
          </LinearGradient>
          <LinearGradient id="g-door" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#0A4D30" />
            <Stop offset="0.5" stopColor="#12784C" />
            <Stop offset="1" stopColor="#0C603C" />
          </LinearGradient>
          <RadialGradient id="g-in" cx="0.5" cy="0.55" r="0.75">
            <Stop offset="0" stopColor="#FFFBE6" />
            <Stop offset="0.6" stopColor="#FFE9A8" />
            <Stop offset="1" stopColor="#9FD3AE" />
          </RadialGradient>
        </Defs>
        <Rect x={left} width={w} height={864} fill={k.joint} />
        {wall.map((d, i) => (
          <Path key={i} d={d} fill={k.brick[i]} />
        ))}
        <Rect x={left} width={w} height={864} fill="url(#g-wall)" />
        {STONES.map((s, i) => (
          <G key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.turn})`}>
            {s.side ? <Rect x={s.side < 0 ? -34 : 2} y={-20} width={32} height={40} rx={5} fill={k.stone[i % 2]} stroke={k.edge} /> : <Rect x={-18} y={-32} width={36} height={32} rx={5} fill={k.stone[i % 2]} stroke={k.edge} />}
          </G>
        ))}
        <G transform="translate(195 176)">
          <Path d="M-26-26h52l-9 46h-34z" fill="#0C603C" />
          <Path d="M0 8V-6M0-2c-8-1-11-6-11-11 7 0 11 4 11 11zM0-4c0-7 4-11 11-11 0 6-3 11-11 11z" stroke="#FFFFFF" strokeWidth={2.2} fill="#5DB383" strokeLinejoin="round" />
        </G>
        <Path d={`M${DX} 844V${DY + R}a${R} ${R} 0 0 1 236 0V844z`} fill="url(#g-in)" />
        {[false, true].map((right) => (
          <G key={String(right)} transform={right ? `translate(${DX + 236} ${DY}) scale(-1 1)` : `translate(${DX} ${DY})`}>
            <G {...moves({ transformBox: "fill-box", transformOrigin: "left center", transform: open ? "scaleX(.14)" : "none", transition: "transform .85s cubic-bezier(.45,0,.25,1)" })}>
              <Path d="M0 660V118A118 118 0 0 1 118 0v660z" fill="url(#g-door)" />
              <Path d="M14 104A96 96 0 0 1 104 20v84z" fill="#F7E6A8" stroke="#0A4D30" strokeWidth={5} />
              <Path d="M104 104L36 40M104 104L18 74" stroke="#0A4D30" strokeWidth={5} />
              {[
                [118, 128],
                [262, 150],
                [430, 150],
              ].map(([y, h]) => (
                <G key={y}>
                  <Rect x={14} y={y! + 6} width={90} height={h!} rx={7} fill="#0A4D30" />
                  <Rect x={17} y={y! + 10} width={84} height={h! - 8} rx={6} fill="#178256" />
                  <Rect x={26} y={y! + 19} width={66} height={h! - 26} rx={5} fill="#12784C" stroke="#2F9A6B" strokeWidth={1.5} />
                </G>
              ))}
              <Path d="M117 0v660" stroke="#083D26" strokeWidth={2} />
            </G>
          </G>
        ))}
        <G transform="translate(195 408)">
          <G {...moves({ transform: open ? "scale(1.9)" : "none", opacity: open ? 0 : 1, transition: "transform .5s cubic-bezier(.5,0,.3,1), opacity .35s" })}>
            <Circle cy={5} r={50} fill="#000000" opacity={0.22} />
            <Circle r={48.5} fill="#F5C842" />
            <Circle r={41.6} fill="#FFFFFF" stroke="#D9A51F" strokeWidth={1.3} />
            <G transform="scale(.867) translate(-60 -60)" strokeLinecap="round" strokeLinejoin="round">
              <Path d="M60 88V58M60 68C46 67 38 58 38 46c14 0 22 8 22 22zM60 62c0-14 8-22 22-22 0 13-8 22-22 22z" fill="#2F8A5B" stroke="#0C603C" strokeWidth={3.5} />
              <Path d="M40 90q20-9 40 0" stroke="#0C603C" strokeWidth={5} fill="none" />
            </G>
          </G>
        </G>
        {[34, 356].map((x) => (
          <G key={x} transform={`translate(${x} 330)`}>
            <Circle r={46} fill="#FFE28A" opacity={k.glow} />
            <Path d="M-4-40h8v18h-8z" fill="#0A4D30" />
            <Path d="M-15-22h30l5 8h-40z" fill="#0C603C" />
            <Path d="M-14-14h28l-4 36h-20z" fill="#FFF3C4" stroke="#0C603C" strokeWidth={3} />
            <Path d="M0-14v36" stroke="#0C603C" strokeWidth={2} />
            <Path d="M-12 22h24l-4 7h-16z" fill="#0C603C" />
          </G>
        ))}
        {over}
      </Svg>
    </View>
  );
}
