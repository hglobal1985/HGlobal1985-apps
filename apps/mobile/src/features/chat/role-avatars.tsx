import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from "react-native-svg";

/**
 * 聊天首頁「全部」裡的三個角色（杜杜龍 2026-12-18）：留言、系統、LINE助理，各有一張專屬的人像頭像（插畫，不是圖示）。
 * 留言＝長髮女生（珊瑚色上衣）、系統＝戴眼鏡穿西裝的男生（藍色）、LINE助理＝綁包包頭、戴耳麥的女生（綠色）。
 * 只用向量圖畫，不用圖片檔；要改長相只改這個檔。
 */
export type RoleAvatarKind = "comment" | "system" | "line";

const SKIN = "#F6D3B8";
const SKIN_DARK = "#E8B998";
const INK = "#2B2420";

/** 共用的臉：耳朵、臉、眉毛、眼睛、鼻子、微笑、腮紅。 */
function Face() {
  return (
    <G>
      <Ellipse cx={32.5} cy={47} rx={4} ry={5} fill={SKIN_DARK} />
      <Ellipse cx={67.5} cy={47} rx={4} ry={5} fill={SKIN_DARK} />
      <Ellipse cx={50} cy={45} rx={17.5} ry={20.5} fill={SKIN} />
      <Path d="M39 39.5 Q43 37.5 47 39.5" stroke={INK} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Path d="M53 39.5 Q57 37.5 61 39.5" stroke={INK} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Ellipse cx={43} cy={45.5} rx={2.1} ry={2.7} fill={INK} />
      <Ellipse cx={57} cy={45.5} rx={2.1} ry={2.7} fill={INK} />
      <Circle cx={43.7} cy={44.6} r={0.7} fill="#FFFFFF" />
      <Circle cx={57.7} cy={44.6} r={0.7} fill="#FFFFFF" />
      <Path d="M50 47.5 Q48.6 51.5 50.6 52" stroke={SKIN_DARK} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <Path d="M44.5 56 Q50 60.5 55.5 56" stroke="#C0504D" strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <Circle cx={39} cy={53} r={3} fill="#F4A3A0" opacity={0.45} />
      <Circle cx={61} cy={53} r={3} fill="#F4A3A0" opacity={0.45} />
    </G>
  );
}

/** 脖子＋肩膀（衣服顏色）。 */
function Body({ shirt }: { shirt: string }) {
  return (
    <G>
      <Rect x={44} y={60} width={12} height={12} rx={3} fill={SKIN_DARK} />
      <Path d="M12 102 C12 80 28 70 50 70 C72 70 88 80 88 102 Z" fill={shirt} />
    </G>
  );
}

export function RoleAvatar({ kind, size }: { kind: RoleAvatarKind; size: number }) {
  const id = `ra-${kind}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={kind === "comment" ? "留言" : kind === "system" ? "系統" : "LINE助理"}>
      <Defs>
        <ClipPath id={id}>
          <Circle cx={50} cy={50} r={50} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`}>
        {kind === "comment" ? (
          <G>
            <Rect width={100} height={100} fill="#FDE2E4" />
            {/* 後面的長髮 */}
            <Path d="M29 46 C28 22 39 16 50 16 C62 16 72 23 71 46 L75 76 C66 80 34 80 25 76 Z" fill="#5A342C" />
            <Body shirt="#F08A7E" />
            <Path d="M40 71 L50 80 L60 71" fill="#FFFFFF" />
            <Face />
            {/* 瀏海 */}
            <Path d="M31.5 42 C32 26 42 21 51 21 C61 21 68.5 28 68.5 42 C63 33 55 29 47 31 C41 32.5 36 36 31.5 42 Z" fill="#5A342C" />
            <Circle cx={33} cy={54} r={1.6} fill="#F7C948" />
            <Circle cx={67} cy={54} r={1.6} fill="#F7C948" />
          </G>
        ) : kind === "system" ? (
          <G>
            <Rect width={100} height={100} fill="#DCE8F5" />
            <Body shirt="#2F4A6D" />
            <Path d="M42 70.5 L50 84 L58 70.5 Z" fill="#FFFFFF" />
            <Path d="M48.3 73 L51.7 73 L53 86 L50 90 L47 86 Z" fill="#3B82C4" />
            <Face />
            {/* 短髮 */}
            <Path d="M32 43 C30 25 41 19 51 19 C62 19 70.5 25.5 68.5 43 C67 34 61 29.5 51 29.5 C43 29.5 35.5 33 32 43 Z" fill="#1F1A17" />
            {/* 眼鏡 */}
            <Circle cx={43} cy={45.5} r={5.6} stroke="#2B2420" strokeWidth={1.5} fill="none" />
            <Circle cx={57} cy={45.5} r={5.6} stroke="#2B2420" strokeWidth={1.5} fill="none" />
            <Path d="M48.6 45 L51.4 45" stroke="#2B2420" strokeWidth={1.5} />
          </G>
        ) : (
          <G>
            <Rect width={100} height={100} fill="#DDF3E2" />
            <Body shirt="#06A94D" />
            <Path d="M42 71 Q50 77 58 71" stroke="#FFFFFF" strokeWidth={2} fill="none" strokeLinecap="round" />
            {/* 包包頭 */}
            <Circle cx={50} cy={17} r={8} fill="#2B1B17" />
            <Face />
            <Path d="M32 44 C31 26 41 20.5 50.5 20.5 C61 20.5 69.5 27 68 44 C64 35 58 31 50 31 C42 31 36 35.5 32 44 Z" fill="#2B1B17" />
            {/* 耳麥 */}
            <Path d="M30 47 C30 28 70 28 70 47" stroke="#3A3A3A" strokeWidth={2.4} fill="none" />
            <Rect x={27} y={42} width={6} height={11} rx={3} fill="#3A3A3A" />
            <Rect x={67} y={42} width={6} height={11} rx={3} fill="#3A3A3A" />
            <Path d="M30 52 Q32 60 42 60" stroke="#3A3A3A" strokeWidth={1.8} fill="none" strokeLinecap="round" />
            <Circle cx={43} cy={60} r={2} fill="#3A3A3A" />
          </G>
        )}
      </G>
    </Svg>
  );
}
