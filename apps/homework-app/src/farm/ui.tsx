import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Sway, useReduceMotion } from "./anim";
import { CropFx } from "./fx";
import type { ArtName } from "./art";
import { F } from "./palette";
import { PixelBox, type BoxTone } from "./pixel-box";
import { Sprite, Tiled } from "./sprite";
import { useTheme } from "@/theme/theme";
import { useSkin } from "./themes";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;
export const Mci = ({ name, size = 24, color = F.text }: { name: string; size?: number; color?: string }) => <MaterialCommunityIcons name={name as IconName} size={size} color={color} />;

/** 遊戲字：深棕字、帶一格硬陰影（像素遊戲常見的字）。light＝淺色字＋深色陰影，放在深色底上用。 */
export function GameText({ children, size = 16, light, style, numberOfLines }: { children: ReactNode; size?: number; light?: boolean; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const garden = useSkin().paper;
  const { c } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { color: light ? "#fff6d8" : garden ? c.text : F.text, fontSize: size, fontWeight: "800", letterSpacing: 0.5 },
        // 像素風：一格硬陰影；花園手帳：不加陰影，淺色字用柔和的深色暈邊
        garden ? (light ? { textShadowColor: "rgba(90,61,34,0.7)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 } : null) : { textShadowColor: light ? "#3d2412" : "rgba(255,240,200,0.9)", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** 像素木框面板（花園主題）。onPress＝整張可點，按下會往下沉一格。 */
export function FarmPanel({ children, tone = "cream", style, innerStyle, onPress, gap = 8 }: { children: ReactNode; tone?: "cream" | "wood" | "dirt" | BoxTone; style?: StyleProp<ViewStyle>; innerStyle?: StyleProp<ViewStyle>; onPress?: () => void; gap?: number }) {
  const box = <PixelBox tone={tone} gap={gap} innerStyle={innerStyle}>{children}</PixelBox>;
  if (!onPress) return <View style={style}>{box}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed && { transform: [{ translateY: 3 }] }]}>
      {box}
    </Pressable>
  );
}

/** 金幣（＝分數）：像素金幣，spin＝慢慢轉。 */
export function Coin({ size = 24, spin }: { size?: number; spin?: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!spin || reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [spin, reduce, v]);
  const scaleX = v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] });
  return (
    <Animated.View style={{ transform: [{ scaleX: spin ? scaleX : 1 }] }}>
      <Sprite name="coin" px={Math.max(1, Math.round(size / 12))} />
    </Animated.View>
  );
}

/** 作物：種子 → 發芽 → 開花（已送出）→ 結果（班主任已通過）。 */
export type CropState = "none" | "draft" | "submitted" | "leader_ok" | "graded" | "returned";
const CROP_ART: Record<CropState, ArtName> = { none: "seed", draft: "sprout", submitted: "flower", leader_ok: "flowerGold", graded: "tomato", returned: "wilt" };
export function Crop({ state, size = 32, delay = 0 }: { state: CropState; size?: number; delay?: number }) {
  const name = CROP_ART[state] ?? "seed";
  const px = Math.max(1, Math.round(size / 16));
  const s = <Sprite name={name} px={px} />;
  if (useSkin().hand) return <CropFx state={state} delay={delay}>{s}</CropFx>; // 蠟筆風格：作物各自「活著」
  return state === "graded" || state === "submitted" || state === "leader_ok" ? <Sway delay={delay} deg={3}>{s}</Sway> : s;
}

/** 田地底：像素風＝翻好的田磚；花園手帳＝圓角的深色土壤紙卡。 */
export function SoilBed({ children, style, selected }: { children?: ReactNode; style?: StyleProp<ViewStyle>; selected?: boolean }) {
  const sk = useSkin();
  if (sk.paper) {
    return <View style={[{ backgroundColor: "#8a5a34", borderRadius: 10, borderWidth: 2, borderColor: selected ? sk.accent : "#5a3a1c", borderStyle: selected ? "dashed" : "solid", overflow: "hidden" }, style]}>{children}</View>;
  }
  return <Tiled name="soil" px={3} style={style}>{children}</Tiled>;
}

/** 頁面標題（杜杜龍 2026-12-02：頁面上方的風景動畫橫幅已全部移除，只留標題與一行說明）。 */
export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ paddingHorizontal: 4, gap: 2 }}>
      <GameText size={22}>{title}</GameText>
      {sub ? <GameText size={13} style={{ color: F.muted }}>{sub}</GameText> : null}
    </View>
  );
}
 // 兩排作物的高度（6 個作業）；每張課程卡一律這個高度
