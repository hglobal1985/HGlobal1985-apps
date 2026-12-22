/**
 * 可換外觀的共用零件（杜杜龍 2026-12-22，規範見 docs/rules/ui-templates.md）：顏色、字、按鈕、整頁層、底部面板。
 * 「外觀」（look）＝一組顏色＋圓角：classic 用全站原本的配色與圓角（tokens.ts），bloom 是試用中的新款（米白底、墨黑按鈕、大圓角膠囊）。
 * 會換樣式的畫面，零件一律用這一份、外面包一層 <LookProvider look="…">：同一份程式換一組外觀就是另一種樣子，不用寫兩次。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackToClose } from "@/lib/back-close";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useTheme } from "@/theme/theme";
import type { Palette } from "@/theme/tokens";
import { useOwnTopBar } from "@/ui";

const LIGHT = {
  bg: "#FBFAF7", card: "#FFFFFF", ink: "#16201B", onInk: "#FFFFFF", soft: "#EFEDE6", soft2: "#F4F2EB", line: "#E4E1D7", sub: "#5B665F", faint: "#6E7972",
  go: "#0B7F58", onGo: "#FFFFFF", blue: "#2F6BEB", bad: "#C0353A", badBg: "#FCE8E8", good: "#0E7A55", goodBg: "#E6F5EE", mark: "#FFE08A", onMark: "#16201B",
  say: "#F2EDFE", sayInk: "#1B1430", mic: "#FFD84D", stat: "#CDEBBB", statInk: "#1B1430", statTrack: "#B9D8A6", statGood: "#077A50", statBad: "#C22F4A",
};
const DARK: typeof LIGHT = {
  bg: "#111613", card: "#1A211D", ink: "#F3F5F1", onInk: "#111613", soft: "#262E29", soft2: "#212824", line: "#313A34", sub: "#B4BFB7", faint: "#98A49C",
  go: "#17A673", onGo: "#06130D", blue: "#7DA4FF", bad: "#FF8F92", badBg: "#3A2022", good: "#5FD3A3", goodBg: "#16332A", mark: "#6B5410", onMark: "#FFF4D0",
  say: "#1C1730", sayInk: "#F3EFFF", mic: "#FFD84D", stat: "#16281A", statInk: "#EEF7E8", statTrack: "#2C4431", statGood: "#5FD3A3", statBad: "#FF8FA0",
};
export type Pal = typeof LIGHT;
/** 原本樣式：全部取自全站設計規範的顏色。 */
const classicPal = (c: Palette, dark: boolean): Pal => ({
  bg: c.background, card: c.surface, ink: c.text, onInk: c.background, soft: c.surfaceMuted, soft2: c.surfaceMuted, line: c.border, sub: c.textMuted, faint: c.textMuted,
  go: c.accent, onGo: c.textOnAccent, blue: c.accent, bad: c.danger, badBg: c.dangerSoft, good: c.success, goodBg: c.successSoft, mark: dark ? "#6B5410" : "#FFE08A", onMark: c.text,
  say: c.background, sayInk: c.text, mic: c.navPill, stat: c.background, statInk: c.text, statTrack: c.surfaceMuted, statGood: c.success, statBad: c.danger,
});
export type Look = "classic" | "bloom";
/** 圓角：按鈕、標籤、卡片、面板、小格子。 */
const SHAPE: Record<Look, { btn: number; tag: number; card: number; panel: number; cell: number }> = {
  classic: { btn: 12, tag: 12, card: 16, panel: 20, cell: 4 },
  bloom: { btn: 999, tag: 16, card: 24, panel: 28, cell: 9 },
};
const LookCtx = createContext<Look>("classic");
export const LookProvider = LookCtx.Provider;
/** 樣式自己畫上方工具列：收起全站標題列，也不疊標題列的陰影。 */
export function OwnTopBar() {
  useOwnTopBar();
  return <Stack.Screen options={{ headerShown: false }} />;
}
/** 樣式沿用全站標題列（從自己畫工具列的樣式換回來時要打開）。 */
export const SiteTopBar = () => <Stack.Screen options={{ headerShown: true }} />;
export const useLook = (): Look => useContext(LookCtx);
export const useShape = () => SHAPE[useLook()];
export function usePal(): Pal {
  const { scheme, c } = useTheme();
  const look = useLook();
  return look === "classic" ? classicPal(c, scheme === "dark") : scheme === "dark" ? DARK : LIGHT;
}


/** 在這個底色上要用深字還是白字。 */
export const inkOn = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#16201B" : "#FFFFFF";
};

export type IconName = ComponentProps<typeof Ionicons>["name"];
type TxtProps = { children: ReactNode; size?: number; w?: "400" | "500" | "600" | "700" | "800" | "900"; color?: string; lines?: number; style?: StyleProp<TextStyle>; right?: boolean; center?: boolean };
export function T({ children, size = 16, w = "500", color, lines, style, right, center }: TxtProps) {
  const p = usePal();
  return (
    <Text numberOfLines={lines} style={[{ fontSize: size, lineHeight: Math.round(size * (size > 26 ? 1.22 : 1.42)), fontWeight: w, color: color ?? p.ink }, right && { textAlign: "right", fontVariant: ["tabular-nums"] }, center && { textAlign: "center" }, style]}>
      {children}
    </Text>
  );
}
export function Ico({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { ink } = usePal();
  return <Ionicons name={name} size={size} color={color ?? ink} />;
}

type Kind = "ink" | "go" | "soft" | "line" | "bad" | "blue";
/** 大膠囊按鈕（高 54）。 */
export function Btn({ label, onPress, kind = "ink", icon, disabled, busy, flex, small }: { label: string; onPress: () => void; kind?: Kind; icon?: IconName; disabled?: boolean; busy?: boolean; flex?: number; small?: boolean }) {
  const p = usePal();
  const { btn: r } = useShape();
  const [bg, fg, bd] = { ink: [p.ink, p.onInk, p.ink], go: [p.go, p.onGo, p.go], soft: [p.soft, p.ink, p.soft], line: [p.card, p.ink, p.ink], bad: [p.soft2, p.bad, p.soft2], blue: [p.blue, inkOn(p.blue), p.blue] }[kind] as [string, string, string];
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress} style={({ pressed }) => [styles.btn, { borderRadius: r, backgroundColor: bg, borderColor: bd, minHeight: small ? 44 : 54, paddingHorizontal: small ? 16 : 20 }, flex ? { flex, flexBasis: 0, minWidth: 0 } : null, off && { opacity: 0.45 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      {icon ? <Ico name={icon} size={small ? 17 : 19} color={fg} /> : null}
      <T size={small ? 15 : 17} w="800" color={fg} lines={1}>
        {busy ? "處理中…" : label}
      </T>
    </Pressable>
  );
}
/** 只有圖示的圓鈕（48）。 */
export function IconBtn({ name, label, onPress, color, bg, size = 48, disabled }: { name: IconName; label: string; onPress: () => void; color?: string; bg?: string; size?: number; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: bg }, disabled && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
      <Ico name={name} size={Math.round(size * 0.5)} color={color} />
    </Pressable>
  );
}
/** 可以按的標籤（選中＝藍底打勾）。 */
export function Tag({ label, count, on, onPress, dot }: { label: string; count?: number; on?: boolean; onPress: () => void; dot?: string }) {
  const p = usePal();
  const { tag: r } = useShape();
  const fg = on ? inkOn(p.blue) : p.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-pressed={!!on} onPress={onPress} style={[styles.tag, { borderRadius: r, backgroundColor: on ? p.blue : p.card, borderColor: on ? p.blue : p.line }]}>
      {on ? <Ico name="checkmark" size={16} color={fg} /> : dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} /> : null}
      <T size={16} w="700" color={fg} lines={1} style={{ flexShrink: 1 }}>
        {label}
      </T>
      {count !== undefined ? (
        <T size={13} color={on ? fg : p.faint}>
          {count}
        </T>
      ) : null}
    </Pressable>
  );
}
export function SearchBox({ value, onChange, placeholder, right }: { value: string; onChange: (v: string) => void; placeholder: string; right?: ReactNode }) {
  const p = usePal();
  return (
    <View style={[styles.search, { backgroundColor: p.soft, borderRadius: useShape().tag }]}>
      <Ico name="search" size={20} color={p.sub} />
      <TextInput {...NO_AUTOFILL} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={p.faint} accessibilityLabel={placeholder} style={[styles.input, { color: p.ink }]} />
      {value ? <IconBtn name="close-circle" label="清除" size={36} color={p.faint} onPress={() => onChange("")} /> : right}
    </View>
  );
}
export function Toggle({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const p = usePal();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} aria-checked={on} onPress={onPress} hitSlop={8} style={{ width: 58, height: 36, borderRadius: 18, padding: 4, backgroundColor: on ? p.go : p.line, alignItems: on ? "flex-end" : "flex-start" }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#fff" }} />
    </Pressable>
  );
}
/** 一段的標題（右邊可以放說明或按鈕）。 */
export const Head = ({ title, note, right }: { title: string; note?: string; right?: ReactNode }) => {
  const p = usePal();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 }}>
      <T size={19} w="800">
        {title}
      </T>
      {note ? <T size={14} color={p.sub} lines={1} style={{ flexShrink: 1 }}>{note}</T> : null}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
};
export const Line = () => <View style={{ height: 1, backgroundColor: usePal().line }} />;

/** 蓋住整個頁面的一層（子頁）：上一頁、返回手勢＝關掉這一層。foot 固定在最下面。 */
export function Layer({ title, onClose, children, right, foot, bg, icon = "chevron-back", max = 760, scroll = true }: { title: string; onClose: () => void; children: ReactNode; right?: ReactNode; foot?: ReactNode; bg?: string; icon?: IconName; max?: number; scroll?: boolean }) {
  const p = usePal();
  const insets = useSafeAreaInsets();
  useBackToClose(onClose);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => Animated.timing(x, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== "web" }).start(), [x]);
  const body = { width: "100%", maxWidth: max, alignSelf: "center", paddingHorizontal: 18, paddingBottom: foot ? 24 : 40 + insets.bottom, gap: 16 } as const;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 20, backgroundColor: bg ?? p.bg, opacity: x, paddingTop: insets.top, transform: [{ translateY: x.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
      <View style={[styles.bar, { maxWidth: max }]}>
        <IconBtn name={icon} label="返回" onPress={onClose} />
        <T size={21} w="800" lines={1} style={{ flex: 1 }}>
          {title}
        </T>
        {right}
      </View>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={body}>
          {children}
        </ScrollView>
      ) : (
        <View style={[body, { flex: 1 }]}>{children}</View>
      )}
      {foot ? <View style={[styles.foot, { maxWidth: max, paddingBottom: 12 + insets.bottom }]}>{foot}</View> : null}
    </Animated.View>
  );
}
/** 一排等寬的選項（一次只選一個，永遠同一列、不換行）。 */
export function Segs<K extends string | number>({ items, value, onPick, label }: { items: { key: K; label: string }[]; value: K; onPick: (k: K) => void; label: string }) {
  const p = usePal();
  const { tag: r } = useShape();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: p.card, borderRadius: r, padding: 4, gap: 2 }}>
      {items.map((x) => {
        const on = x.key === value;
        return (
          <Pressable key={x.key} accessibilityRole="tab" accessibilityLabel={x.label} aria-selected={on} onPress={() => onPick(x.key)} style={{ flexGrow: x.label.length + 2, flexBasis: 0, minWidth: 0, minHeight: 44, borderRadius: Math.max(6, r - 3), alignItems: "center", justifyContent: "center", backgroundColor: on ? p.ink : "transparent" }}>
            <T size={15} w={on ? "800" : "600"} color={on ? p.onInk : p.ink} lines={1}>{x.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
/** 蓋滿整頁的視窗如果寫在按鈕旁邊（不是最外層），用 <AtRoot> 包起來，會搬到最近的 <LayerRoot> 那一層顯示。 */
const RootSlot = createContext<((n: ReactNode) => void) | null>(null);
export function LayerRoot({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(null);
  return (
    <RootSlot.Provider value={setNode}>
      {children}
      {node}
    </RootSlot.Provider>
  );
}
export function AtRoot({ children }: { children: ReactNode }) {
  const put = useContext(RootSlot);
  useEffect(() => put?.(children));
  useEffect(() => () => put?.(null), [put]);
  return put ? null : <>{children}</>;
}
/** 從下面升起來的面板：後面的畫面還看得到（可以邊調邊看格子變化）；上一頁＝關掉。 */
export function Panel({ onClose, children, onHeight }: { onClose: () => void; children: ReactNode; onHeight?: (h: number) => void }) {
  const p = usePal();
  const { panel: r } = useShape();
  const insets = useSafeAreaInsets();
  useBackToClose(onClose);
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => Animated.spring(y, { toValue: 0, useNativeDriver: Platform.OS !== "web", bounciness: 3, speed: 18 }).start(), [y]);
  return (
    <Animated.View onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)} style={[styles.panel, { borderTopLeftRadius: r, borderTopRightRadius: r, backgroundColor: p.card, paddingBottom: 16 + insets.bottom, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 460] }) }] }]}>
      {children}
    </Animated.View>
  );
}
/** 白底卡片。 */
export function Card({ children, style, bg }: { children: ReactNode; style?: StyleProp<ViewStyle>; bg?: string }) {
  const p = usePal();
  return <View style={[{ backgroundColor: bg ?? p.card, borderRadius: useShape().card, padding: 18, gap: 12 }, style]}>{children}</View>;
}
/** 一整列可以按的入口（圖示、名稱、說明、箭頭）。 */
export function NavRow({ icon, title, note, onPress, color }: { icon: IconName; title: string; note?: string; onPress: () => void; color?: string }) {
  const p = usePal();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, borderBottomWidth: 1, borderColor: p.line }, pressed && { opacity: 0.6 }]}>
      <Ico name={icon} color={color} />
      <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
        <T size={17} w="700">{title}</T>
        {note ? <T size={14} color={p.sub}>{note}</T> : null}
      </View>
      <Ico name="chevron-forward" size={18} color={p.faint} />
    </Pressable>
  );
}
/** 一條比例（底條＋有色條）。 */
export const Meter = ({ pct, color, track, h = 14 }: { pct: number; color: string; track?: string; h?: number }) => {
  const p = usePal();
  return (
    <View style={{ height: h, borderRadius: h / 2, backgroundColor: track ?? p.soft, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: h, borderRadius: h / 2, backgroundColor: color }} />
    </View>
  );
};
/** 把句子裡的某個詞塗上螢光筆。 */
export function Marked({ text, word, size = 16 }: { text: string; word: string; size?: number }) {
  const p = usePal();
  const parts = word ? text.split(word) : [text];
  return (
    <T size={size} color={p.sub} style={{ flex: 1 }}>
      {parts.map((s, i) => (
        <Text key={i}>
          {i ? <Text style={{ backgroundColor: p.mark, color: p.onMark, fontWeight: "700" }}>{word}</Text> : null}
          {s}
        </Text>
      ))}
    </T>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 2 },
  tag: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 48, maxWidth: "100%", paddingHorizontal: 15, borderWidth: 1.5 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingLeft: 16, paddingRight: 8 },
  input: { flex: 1, minWidth: 0, fontSize: 17, minHeight: 50, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {}) },
  bar: { flexDirection: "row", alignItems: "center", gap: 4, width: "100%", alignSelf: "center", minHeight: 60, paddingLeft: 8, paddingRight: 12 },
  foot: { width: "100%", alignSelf: "center", paddingHorizontal: 18, paddingTop: 10, gap: 10 },
  panel: { position: "absolute", bottom: 0, zIndex: 15, width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 20, paddingTop: 10, gap: 14, ...(Platform.OS === "web" ? ({ boxShadow: "0 -10px 40px rgba(0,0,0,.16)" } as object) : { elevation: 16 }) },
});
