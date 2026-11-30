import type { ReactNode } from "react";
import { Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

/**
 * 像素風方框：四個角是「階梯狀」的缺角（不是圓角）、深棕外框、裡面上亮下暗的邊、底下一條硬陰影。
 * 長相是 16 位元遊戲選單的調性（原創畫法，沒有用原作圖片）。
 */
export type BoxTone = "cream" | "wood" | "dirt" | "green" | "gold" | "red" | "blue" | "sky";
const TONES: Record<BoxTone, { fill: string; light: string; edge: string; ink: string }> = {
  cream: { fill: "#fff0c6", light: "#fffaf0", edge: "#e6c98a", ink: "#6e4322" },
  wood: { fill: "#e0aa63", light: "#f2cb90", edge: "#b9783a", ink: "#4a2b14" },
  dirt: { fill: "#a8692f", light: "#c3843f", edge: "#84511f", ink: "#3d2412" },
  green: { fill: "#74bd3f", light: "#a9de6e", edge: "#4a9a2c", ink: "#2c5a1a" },
  gold: { fill: "#f8d35e", light: "#fdeb9f", edge: "#e0a21e", ink: "#7a5410" },
  red: { fill: "#d9443a", light: "#f27a6e", edge: "#a52b2b", ink: "#5e1414" },
  blue: { fill: "#63a0e0", light: "#9cc8f2", edge: "#3f78c0", ink: "#1f3d70" },
  sky: { fill: "#a9d8f5", light: "#d4efff", edge: "#7ab8e0", ink: "#2f5a80" },
};
export const SHADOW = "#3d2412";

/** 階梯缺角的底色（兩塊交疊的長方形）。 */
function Notch({ color, n }: { color: string; n: number }) {
  return (
    <>
      <View pointerEvents="none" style={{ position: "absolute", left: n, right: n, top: 0, bottom: 0, backgroundColor: color }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: n, bottom: n, backgroundColor: color }} />
    </>
  );
}

export function PixelBox({ children, tone = "cream", bw = 3, pad = 12, gap = 8, shadow = true, style, innerStyle }: { children?: ReactNode; tone?: BoxTone; bw?: number; pad?: number; gap?: number; shadow?: boolean; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle> }) {
  const t = TONES[tone];
  const ink = Math.max(2, bw - 1);
  return (
    <View style={[{ paddingBottom: shadow ? bw + 1 : 0 }, style]}>
      {shadow ? <View pointerEvents="none" style={{ position: "absolute", left: bw, right: bw, bottom: 0, height: bw * 2 + 1, backgroundColor: SHADOW }} /> : null}
      <View>
        <Notch color={t.ink} n={bw} />
        <View style={{ margin: ink }}>
          <Notch color={t.edge} n={Math.max(1, bw - 2)} />
          <View style={{ margin: 0, backgroundColor: t.fill, borderTopWidth: bw, borderLeftWidth: bw, borderTopColor: t.light, borderLeftColor: t.light, borderBottomWidth: bw, borderRightWidth: bw, borderBottomColor: t.edge, borderRightColor: t.edge, padding: pad, gap }}>
            <View style={[{ gap }, innerStyle]}>{children}</View>
          </View>
        </View>
      </View>
    </View>
  );
}

/** 像素風按鈕：階梯缺角、按下去往下沉一格；深色按鈕白字帶硬陰影、淺色按鈕深棕字。 */
export function PixelButton({ label, onPress, tone = "green", disabled, small, icon, flex, style, textStyle }: { label: string; onPress: () => void; tone?: BoxTone; disabled?: boolean; small?: boolean; icon?: ReactNode; flex?: boolean; style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> }) {
  const t = TONES[tone];
  const bw = 3;
  const lightFill = tone === "cream" || tone === "gold" || tone === "wood" || tone === "sky";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{ opacity: disabled ? 0.55 : 1, flex: flex ? 1 : undefined }, style, { paddingTop: pressed ? 3 : 0, paddingBottom: pressed ? 0 : 3 }]}
    >
      <View>
        <Notch color={t.ink} n={bw} />
        <View style={{ margin: 2 }}>
          <View style={{ backgroundColor: t.fill, borderTopWidth: bw, borderLeftWidth: bw, borderTopColor: t.light, borderLeftColor: t.light, borderBottomWidth: bw, borderRightWidth: bw, borderBottomColor: t.edge, borderRightColor: t.edge, minHeight: small ? 38 : 50, paddingHorizontal: small ? 12 : 18, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
            {icon}
            <Text
              numberOfLines={1}
              style={[{ color: lightFill ? "#3d2412" : "#fff", fontWeight: "800", fontSize: small ? 15 : 17, letterSpacing: 1, textShadowColor: lightFill ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 }, textStyle]}
            >
              {label}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
