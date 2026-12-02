import type { ReactNode } from "react";
import { Animated, Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useEnter, usePressSquish, useWiggle } from "./fx";
import { useFarmTheme, useSkin, type ThemeId } from "./themes";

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

// ───────────── 花園手帳風格：紙卡片（圓角、車線、柔和陰影）─────────────
type PaperTable = Record<BoxTone, { fill: string; edge: string; stitch: string }>;
const PAPER_OCEAN: PaperTable = {
  cream: { fill: "#f8fcff", edge: "#6a96b0", stitch: "#a4c4d8" },
  wood: { fill: "#e0ecf5", edge: "#6a96b0", stitch: "#a4c4d8" },
  dirt: { fill: "#7a98ac", edge: "#3f5a6c", stitch: "#a8c0d0" },
  green: { fill: "#d6efe2", edge: "#5a9a7a", stitch: "#9ac8b0" },
  gold: { fill: "#e6f2ff", edge: "#4a86b8", stitch: "#8ab4d8" },
  red: { fill: "#ffe0dc", edge: "#d9806a", stitch: "#e8a898" },
  blue: { fill: "#d4e8fb", edge: "#5a8ac0", stitch: "#8ab0d8" },
  sky: { fill: "#e3f0fb", edge: "#7aa0c0", stitch: "#a8c8e0" },
};
const PAPER_CRAYON: PaperTable = {
  cream: { fill: "#fffdf0", edge: "#4a3a5a", stitch: "#4a3a5a" },
  wood: { fill: "#fff2b8", edge: "#4a3a5a", stitch: "#4a3a5a" },
  dirt: { fill: "#d9964a", edge: "#4a3a5a", stitch: "#4a3a5a" },
  green: { fill: "#d2f4cc", edge: "#2a8a38", stitch: "#2a8a38" },
  gold: { fill: "#ffe27a", edge: "#a8661a", stitch: "#a8661a" },
  red: { fill: "#ffd0c8", edge: "#b8261c", stitch: "#b8261c" },
  blue: { fill: "#cfe4ff", edge: "#1f5aa8", stitch: "#1f5aa8" },
  sky: { fill: "#dcefff", edge: "#4a3a5a", stitch: "#4a3a5a" },
};
/** 手繪感：四個角圓的大小不一樣，像用手畫出來的框。 */
const HAND_RADII: ViewStyle = { borderTopLeftRadius: 18, borderTopRightRadius: 8, borderBottomRightRadius: 16, borderBottomLeftRadius: 10 };
const handLift = (on: boolean): ViewStyle => (on ? { shadowColor: "#4a3a5a", shadowOffset: { width: 3, height: 4 }, shadowOpacity: 0.28, shadowRadius: 0, elevation: 2 } : {});
const PAPER_GARDEN: PaperTable = {
  cream: { fill: "#fff6e0", edge: "#a9854f", stitch: "#d8b878" },
  wood: { fill: "#f0d9a8", edge: "#a9854f", stitch: "#c9a96a" },
  dirt: { fill: "#9a6a42", edge: "#5a3a1c", stitch: "#c89a6a" },
  green: { fill: "#d6efc4", edge: "#6a9a4a", stitch: "#9ac47a" },
  gold: { fill: "#ffe9a8", edge: "#c9a24a", stitch: "#e0c070" },
  red: { fill: "#ffd9d0", edge: "#d9805a", stitch: "#e8a890" },
  blue: { fill: "#d4e8fb", edge: "#6a9ac8", stitch: "#9ac0e0" },
  sky: { fill: "#dff1e6", edge: "#7aaa90", stitch: "#a8d0b8" },
};
const lift = (on: boolean): ViewStyle => (on ? { shadowColor: "#3a2410", shadowOffset: { width: 2, height: 4 }, shadowOpacity: 0.28, shadowRadius: 4, elevation: 3 } : {});
function PaperBox({ theme, children, tone = "cream", pad = 12, gap = 8, shadow = true, style, innerStyle }: { theme: ThemeId; children?: ReactNode; tone?: BoxTone; pad?: number; gap?: number; shadow?: boolean; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle> }) {
  const hand = useSkin().hand;
  const enter = useEnter(hand); // 蠟筆風格：卡片進場時一張接一張彈出來
  const t = ((theme === "crayon" || theme === "ada") ? PAPER_CRAYON : theme === "ocean" ? PAPER_OCEAN : PAPER_GARDEN)[tone];
  if (hand)
    return (
      <Animated.View style={[{ backgroundColor: t.fill, borderColor: t.edge, borderWidth: 3, padding: pad, ...HAND_RADII, ...handLift(shadow) }, style, enter]}>
        <View style={[{ gap }, innerStyle]}>{children}</View>
      </Animated.View>
    );
  return (
    <View style={[{ backgroundColor: t.fill, borderColor: t.edge, borderWidth: 1.8, borderRadius: 9, padding: pad, ...lift(shadow) }, style]}>
      <View pointerEvents="none" style={{ position: "absolute", left: 4, right: 4, top: 4, bottom: 4, borderRadius: 6, borderWidth: 1.2, borderColor: t.stitch, borderStyle: "dashed" }} />
      <View style={[{ gap }, innerStyle]}>{children}</View>
    </View>
  );
}

export function PixelBox(props: { children?: ReactNode; tone?: BoxTone; bw?: number; pad?: number; gap?: number; shadow?: boolean; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle> }) {
  const theme = useFarmTheme();
  return theme !== "pixel" ? <PaperBox theme={theme} {...props} /> : <PixelBoxImpl {...props} />;
}

function PixelBoxImpl({ children, tone = "cream", bw = 3, pad = 12, gap = 8, shadow = true, style, innerStyle }: { children?: ReactNode; tone?: BoxTone; bw?: number; pad?: number; gap?: number; shadow?: boolean; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle> }) {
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
type BtnProps = { label: string; onPress: () => void; tone?: BoxTone; disabled?: boolean; small?: boolean; icon?: ReactNode; flex?: boolean; style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> };

/** 花園手帳風格的按鈕：主要動作＝玫瑰粉實心；取消＝奶油紙標籤加粉紅虛線；其他＝牛皮紙標籤。 */
function PaperButton({ label, onPress, tone = "green", disabled, small, icon, flex, style, textStyle }: BtnProps) {
  const sk = useSkin();
  const press = usePressSquish(sk.hand); // 蠟筆風格：按下「啵」一下（彈簧）
  const wiggle = useWiggle(sk.hand && tone === "green" && !disabled); // 主要按鈕隔幾秒搖一搖
  const solid = tone === "green" ? { bg: sk.accent, edge: sk.accentEdge, fg: "#fff" } : tone === "red" ? { bg: "#c8402e", edge: "#8f2a1e", fg: "#fff" } : null;
  const soft = tone === "cream" ? { bg: sk.cream, edge: sk.edge, fg: sk.accentEdge, dash: sk.accent } : tone === "gold" ? { bg: "#ffe9a8", edge: "#c9a24a", fg: "#7a5410", dash: "#d8b050" } : tone === "sky" || tone === "blue" ? { bg: "#d4e8fb", edge: "#6a9ac8", fg: "#2f5a80", dash: "#8ab0d8" } : { bg: sk.wood, edge: sk.edge, fg: "#3d3020", dash: sk.stitch };
  const c: { bg: string; edge: string; fg: string; dash?: string } = solid ?? soft;
  if (sk.hand)
    // 手繪感按鈕：粗框、不規則圓角、硬陰影，字帶一點深色描邊
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={[{ opacity: disabled ? 0.55 : 1, flex: flex ? 1 : undefined }, style]}
      >
        <Animated.View style={[{ backgroundColor: c.bg, borderColor: solid ? c.edge : sk.edge, borderWidth: 3, ...HAND_RADII, minHeight: small ? 38 : 50, paddingHorizontal: small ? 14 : 18, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, ...handLift(true) }, wiggle, press.style]}>
          {icon}
          <Text numberOfLines={1} style={[{ color: c.fg, fontWeight: "800", fontSize: small ? 15 : 17, letterSpacing: 1, ...(solid ? { textShadowColor: c.edge, textShadowOffset: { width: 1.5, height: 1.5 }, textShadowRadius: 0 } : null) }, textStyle]}>
            {label}
          </Text>
        </Animated.View>
      </Pressable>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{ opacity: disabled ? 0.55 : 1, flex: flex ? 1 : undefined, transform: [{ translateY: pressed ? 2 : 0 }] }, style]}
    >
      <View style={{ backgroundColor: c.bg, borderColor: c.edge, borderWidth: 2, borderRadius: small ? 16 : 10, minHeight: small ? 38 : 50, paddingHorizontal: small ? 14 : 18, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, ...lift(true) }}>
        {c.dash ? <View pointerEvents="none" style={{ position: "absolute", left: 5, right: 5, top: 5, bottom: 5, borderRadius: small ? 11 : 6, borderWidth: 1.4, borderColor: c.dash, borderStyle: "dashed" }} /> : null}
        {icon}
        <Text numberOfLines={1} style={[{ color: c.fg, fontWeight: "800", fontSize: small ? 15 : 17, letterSpacing: 1 }, textStyle]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function PixelButton(props: BtnProps) {
  const theme = useFarmTheme();
  return theme !== "pixel" ? <PaperButton {...props} /> : <PixelButtonImpl {...props} />;
}

function PixelButtonImpl({ label, onPress, tone = "green", disabled, small, icon, flex, style, textStyle }: BtnProps) {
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
