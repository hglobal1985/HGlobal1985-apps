import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { Icon } from "./icon";

/**
 * 膠囊列（杜杜龍 2026-12-11 永久指示：一列膠囊「強制顯示在同一列」，全站都是如此）。
 * 不換行；放不下時每顆膠囊自己縮、文字尾端顯示「…」，不會掉到第二列。
 * 新增「並排的膠囊標籤」一律用 PillRow＋OutlinePill，不要自己用 flexWrap 排。
 */
export function PillRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export type OutlinePillTone = "muted" | "text" | "accent";

/** 外框膠囊（keep＝這顆不縮，空間不夠時讓同一列其他膠囊縮）：左圖示＋文字（一行，放不下顯示…）＋可選的右圖示；給 onPress 就能點（觸控高度 36 以上）。 */
export function OutlinePill({ icon, text, tone = "muted", trailIcon, trailColor, onPress, label, keep }: { keep?: boolean; icon?: string; text: string; tone?: OutlinePillTone; trailIcon?: string; trailColor?: string; onPress?: () => void; label?: string }) {
  const { c } = useTheme();
  const color = tone === "accent" ? c.accentText : tone === "text" ? c.text : c.textMuted;
  const body = (
    <>
      {icon ? <Icon name={icon as never} size={18} color={color} /> : null}
      <Text style={[styles.text, { color }]} numberOfLines={1}>
        {text}
      </Text>
      {trailIcon ? <Icon name={trailIcon as never} size={18} color={trailColor ?? color} /> : null}
    </>
  );
  const st = [styles.pill, { borderColor: color }, keep ? { flexShrink: 0 } : null];
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? text} style={st}>
      {body}
    </Pressable>
  ) : (
    <View accessibilityRole="text" accessibilityLabel={label ?? text} style={st}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: space.sm, minWidth: 0, maxWidth: "100%" },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, minHeight: 36 },
  text: { flexShrink: 1, minWidth: 0, fontSize: 13, fontWeight: "800" },
});
