import { useMemo } from "react";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";

/**
 * 聊天首頁「全部」裡的三位 AI 助理頭像（杜杜龍 2026-12-18 從 10 款科幻風格挑了 3、7、10，三位風格各不相同）：
 * AI助理(網友留言)＝③霓虹賽博（粉紅）、AI助理(報名與審核)＝⑦銀河太空人（藍紫）、AI助理(LINE)＝⑩量子萌系機器人（綠）。
 * 只用漸層與基本圖形畫（不用圖片檔、不用模糊濾鏡）；要改長相只改這個檔。右上角／胸前的小徽章：對話泡泡、齒輪、LINE。
 */
export type RoleAvatarKind = "comment" | "system" | "line";

const LABEL: Record<RoleAvatarKind, string> = { comment: "AI助理(網友留言)", system: "AI助理(報名與審核)", line: "AI助理(LINE)" };
let seq = 0;

/** 固定位置的星星（每次畫都一樣）。 */
function stars(n: number, seed: number) {
  const out: { x: number; y: number; r: number; o: number }[] = [];
  let x = seed;
  const next = () => ((x = (x * 9301 + 49297) % 233280), x / 233280);
  for (let i = 0; i < n; i++) out.push({ x: next() * 100, y: next() * 100, r: i % 3 ? 0.4 : 0.8, o: i % 2 ? 0.5 : 0.9 });
  return out;
}
const STARS_BG = stars(30, 78);
const STARS_VISOR = stars(18, 186);

function Bubble({ x, y, s, col }: { x: number; y: number; s: number; col: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`}>
      <Path d="M-8 -6 h16 a3 3 0 0 1 3 3 v8 a3 3 0 0 1 -3 3 h-9 l-5 4 v-4 h-2 a3 3 0 0 1 -3 -3 v-8 a3 3 0 0 1 3 -3z" fill={col} />
      <Circle cx={-4} cy={1} r={1.3} fill="#fff" />
      <Circle cx={0} cy={1} r={1.3} fill="#fff" />
      <Circle cx={4} cy={1} r={1.3} fill="#fff" />
    </G>
  );
}
function Gear({ x, y, s, col }: { x: number; y: number; s: number; col: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Rect key={i} x={-2} y={-11} width={4} height={5} rx={1} fill={col} transform={`rotate(${i * 45})`} />
      ))}
      <Circle r={7.5} fill={col} />
      <Circle r={3} fill="#fff" />
    </G>
  );
}
function LineMark({ x, y, s, col }: { x: number; y: number; s: number; col: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`}>
      <Rect x={-10} y={-8} width={20} height={15} rx={6} fill={col} />
      <Path d="M-3 7 l-3 5 l7 -5z" fill={col} />
      <SvgText x={0} y={2.6} fontSize={6.5} fontWeight="900" textAnchor="middle" fill="#fff">
        LINE
      </SvgText>
    </G>
  );
}

/** ③ 霓虹賽博：粉紅系、發光護目鏡、漸層頭髮。 */
function Neon({ id }: { id: string }) {
  const a = "#ff5fa2", b = "#ffb86b";
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor="#0a0716" />
        </LinearGradient>
        <LinearGradient id={`${id}hr`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor={b} />
        </LinearGradient>
      </Defs>
      <Rect width={100} height={100} fill="#0a0716" />
      <Rect width={100} height={100} fill={`url(#${id}bg)`} opacity={0.6} />
      <Path d="M0 80 L100 70 M0 90 L100 84" stroke={b} strokeOpacity={0.35} />
      <Path d="M30 40 C30 22 42 16 52 16 C66 16 72 28 70 44 C68 60 62 70 50 70 C38 70 32 58 30 40Z" fill="#f3d9c8" />
      <Path d="M28 44 C24 18 46 8 60 12 C78 16 78 36 72 48 L70 32 C62 26 46 28 36 24 Z" fill={`url(#${id}hr)`} />
      <Rect x={33} y={38} width={34} height={9} rx={4.5} fill="#111" stroke={a} strokeWidth={1.2} />
      <Rect x={35} y={40} width={30} height={5} rx={2.5} fill={a} opacity={0.85} />
      <Path d="M45 60 Q50 63 55 60" stroke="#c0396b" strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Path d="M60 52 l6 2 l-2 4" stroke={b} strokeWidth={0.9} fill="none" />
      <Path d="M20 100 Q22 76 50 74 Q78 76 80 100" fill="#151026" stroke={a} strokeWidth={1.4} />
      <Path d="M40 76 L50 88 L60 76" stroke={b} strokeWidth={1.2} fill="none" />
      <Bubble x={82} y={24} s={0.85} col={a} />
    </G>
  );
}

/** ⑦ 銀河太空人：藍紫系、頭盔面罩映著銀河。 */
function Astronaut({ id }: { id: string }) {
  const a = "#4da3ff", b = "#a77bff";
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}vs`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#14235e" />
          <Stop offset="1" stopColor="#020309" />
        </LinearGradient>
        <RadialGradient id={`${id}sh`} cx="40%" cy="35%" r="60%">
          <Stop offset="0" stopColor="#ffffff" />
          <Stop offset="1" stopColor="#9aa4bd" />
        </RadialGradient>
        <ClipPath id={`${id}vc`}>
          <Ellipse cx={50} cy={46} rx={22} ry={18} />
        </ClipPath>
      </Defs>
      <Rect width={100} height={100} fill="#04050c" />
      {STARS_BG.map((s, i) => (
        <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />
      ))}
      <Circle cx={50} cy={44} r={30} fill={`url(#${id}sh)`} />
      <Ellipse cx={50} cy={46} rx={22} ry={18} fill={`url(#${id}vs)`} />
      <G clipPath={`url(#${id}vc)`}>
        {STARS_VISOR.map((s, i) => (
          <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />
        ))}
        <Ellipse cx={44} cy={52} rx={26} ry={5} fill={b} opacity={0.5} transform="rotate(-18 44 52)" />
      </G>
      <Path d="M34 38 Q40 32 48 32" stroke="#fff" strokeOpacity={0.8} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Path d="M16 100 Q18 74 50 72 Q82 74 84 100" fill="#e9edf5" />
      <Rect x={40} y={80} width={20} height={12} rx={2} fill="#3a4157" />
      <Circle cx={45} cy={86} r={2} fill={a} />
      <Circle cx={51} cy={86} r={2} fill={b} />
      <Gear x={82} y={22} s={0.8} col={a} />
    </G>
  );
}

/** ⑩ 量子萌系機器人：綠色系、天線、笑瞇瞇的發光眼睛。 */
function CuteBot({ id }: { id: string }) {
  const a = "#22e39b", b = "#7dffd8";
  return (
    <G>
      <Defs>
        <RadialGradient id={`${id}bg`} cx="50%" cy="40%" r="70%">
          <Stop offset="0" stopColor="#0b4a36" />
          <Stop offset="1" stopColor="#05060f" />
        </RadialGradient>
        <RadialGradient id={`${id}gl`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={a} stopOpacity={0.9} />
          <Stop offset="1" stopColor={a} stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={`${id}hd`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#f4f6ff" />
          <Stop offset="1" stopColor="#aab3cf" />
        </LinearGradient>
      </Defs>
      <Rect width={100} height={100} fill={`url(#${id}bg)`} />
      <Circle cx={50} cy={50} r={38} fill={`url(#${id}gl)`} />
      <Line x1={50} y1={22} x2={50} y2={12} stroke="#cfd6ea" strokeWidth={2} />
      <Circle cx={50} cy={10} r={4} fill={b} />
      <Path d="M28 30 L22 16 L36 24Z" fill={a} />
      <Path d="M72 30 L78 16 L64 24Z" fill={a} />
      <Rect x={24} y={22} width={52} height={44} rx={20} fill={`url(#${id}hd)`} />
      <Rect x={30} y={32} width={40} height={24} rx={12} fill="#0b0e1c" />
      <Path d="M37 46 Q41 38 45 46" stroke={b} strokeWidth={3} fill="none" strokeLinecap="round" />
      <Path d="M55 46 Q59 38 63 46" stroke={b} strokeWidth={3} fill="none" strokeLinecap="round" />
      <Path d="M46 50 Q50 54 54 50" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Ellipse cx={33} cy={52} rx={3} ry={1.6} fill={a} opacity={0.7} />
      <Ellipse cx={67} cy={52} rx={3} ry={1.6} fill={a} opacity={0.7} />
      <Path d="M24 100 Q26 72 50 70 Q74 72 76 100" fill={`url(#${id}hd)`} />
      <Circle cx={50} cy={84} r={7} fill="#0b0e1c" stroke={a} strokeWidth={1.5} />
      <LineMark x={50} y={84} s={0.45} col={a} />
    </G>
  );
}

export function RoleAvatar({ kind, size }: { kind: RoleAvatarKind; size: number }) {
  // 同一頁會出現很多個頭像：每個用自己的漸層編號，避免互相蓋掉。
  const id = useMemo(() => `ra${kind}${++seq}`, [kind]);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={LABEL[kind]}>
      <Defs>
        <ClipPath id={`${id}c`}>
          <Circle cx={50} cy={50} r={50} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id}c)`}>{kind === "comment" ? <Neon id={id} /> : kind === "system" ? <Astronaut id={id} /> : <CuteBot id={id} />}</G>
    </Svg>
  );
}
