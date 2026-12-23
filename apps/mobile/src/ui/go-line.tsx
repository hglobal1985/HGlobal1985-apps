import { router, type Href } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { AskChip, useAskChip } from "@/ui/ask-chip";
import { AppText } from "@/ui/text";

/**
 * 【全站共用】一行文字裡的人名、課程名稱、中心名稱都可以點（杜杜龍 2026-12-23「全網皆如此」）：
 * 點名稱 → 右邊浮出綠色小膠囊（和「認識他」同一個 AskChip）→ 再按膠囊才前往；約 3 秒沒按自動收起。
 * 人名＝「認識他」、課程＝「去學習」、中心＝「去中心」。名稱很長、右邊放不下時，膠囊蓋在名稱尾巴上，不會被切掉、也不推擠旁邊的字。
 * 用法：`<GoLine parts={[goPerson("王小美", sub), " 報名課程"]} />`；沒有編號的名稱自動變成一般文字，不能點。
 */
type Go = { label: string; icon: ComponentProps<typeof AskChip>["icon"]; href: string };
export type GoPart = string | { text: string; go: Go };

export const goPerson = (text: string, sub?: string | null): GoPart => (text && sub ? { text, go: { label: "認識他", icon: "eye-outline", href: `/people?sub=${encodeURIComponent(sub)}` } } : text);
export const goCourse = (text: string, id?: string | null): GoPart => (text && id ? { text, go: { label: "去學習", icon: "book-outline", href: `/course/${encodeURIComponent(id)}` } } : text);
export const goCenter = (text: string): GoPart => (text ? { text, go: { label: "去中心", icon: "business-outline", href: `/courses?center=${encodeURIComponent(text)}` } } : text);
/** 好幾門課：中間用「、」隔開，每一門各自可以點。 */
export const goCourses = (list: { id?: string | null; title: string }[]): GoPart[] => list.flatMap((x, i) => [...(i ? ["、"] : []), goCourse(x.title, x.id)]);

export function GoLine({ parts, style, variant, tone, wrap }: { parts: GoPart[]; style?: StyleProp<TextStyle>; variant?: ComponentProps<typeof AppText>["variant"]; tone?: ComponentProps<typeof AppText>["tone"]; /** 外框樣式（例如並排時要 flex: 1）。 */ wrap?: StyleProp<ViewStyle> }) {
  const ask = useAskChip();
  const [sel, setSel] = useState(-1);
  const [box, setBox] = useState<Record<number, { x: number; y: number; width: number; height: number }>>({});
  const list = parts.filter((p) => (typeof p === "string" ? p : p.text));
  if (!list.length) return null;
  const text = (t: string) => (variant || tone ? <AppText variant={variant} tone={tone} style={style}>{t}</AppText> : <Text style={style}>{t}</Text>);
  const cur = list[sel];
  const at = box[sel];
  const tap = (i: number) => {
    if (ask.open && sel === i) return ask.close();
    ask.close(); // 換點另一個名稱：重新計時
    setSel(i);
    setTimeout(ask.show, 0);
  };
  return (
    <View style={[styles.line, wrap]}>
      {list.map((p, i) =>
        typeof p === "string" ? (
          <View key={i} style={styles.part}>{text(p)}</View>
        ) : (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={`${p.text}，點一下顯示「${p.go.label}」`}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            onLayout={(e) => {
              const l = e.nativeEvent.layout;
              setBox((b) => ({ ...b, [i]: l }));
            }}
            onPress={() => tap(i)}
            style={({ pressed }) => [styles.part, pressed && { opacity: 0.6 }]}
          >
            {text(p.text)}
          </Pressable>
        ),
      )}
      {ask.open && at && cur && typeof cur !== "string" ? (
        <View pointerEvents="box-none" style={[styles.over, { top: at.y, height: at.height }]}>
          <View pointerEvents="none" style={{ width: at.x + at.width + 4, flexShrink: 1, minWidth: 0 }} />
          <AskChip
            icon={cur.go.icon}
            label={cur.go.label}
            a11y={`${cur.go.label}：${cur.text}`}
            onPress={() => {
              ask.close();
              router.push(cur.go.href as Href);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline" },
  part: { maxWidth: "100%", flexShrink: 1 },
  over: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", zIndex: 3 },
});
