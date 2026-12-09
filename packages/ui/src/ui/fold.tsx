import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Icon } from "./icon";
import { AppText } from "./text";

/**
 * 可收合區塊（杜杜龍 2026-11-26 永久指示：設定頁裡所有控制頁面的子標題列／區塊，預設全部收起，點標題列才展開細項）。
 * 設定下的各管理頁一律用它包住「有標題的區塊」：標題列整條可點（右側箭頭），預設收起；`defaultOpen` 只給特殊情況（不要隨便用）。
 * `right` 放標題列右側的小資訊（張數、狀態…，不可點）。`card`＝標題列與內容包在一張卡片裡（預設是）。
 */
export function Fold({ title, right, children, defaultOpen = false, card = true }: { title: string; right?: ReactNode; children: ReactNode; defaultOpen?: boolean; card?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={card ? [styles.card, { backgroundColor: c.surface, borderColor: c.border }] : undefined}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${title}，${open ? "點一下收起" : "點一下展開"}`} onPress={() => setOpen((v) => !v)} style={styles.head}>
        <AppText variant="headline" style={{ flex: 1, fontWeight: "800" }}>
          {title}
        </AppText>
        {right}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

/**
 * 展開後「下一層」的內容外框（杜杜龍 2026-12-09：統計分析「進階統計」展開後底下一層和上一層長得一模一樣，會錯亂）：
 * 左邊一條綠色直線＋往右縮排，一眼看出「這些是上面那一列裡面的東西」；巢狀幾層就縮幾層。
 * 可展開的標題列打開時，請搭配 `foldHeadOpen(c)` 讓標題列變淡綠底、綠框，和底下的直線同一個顏色。
 */
export function FoldNest({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={[styles.nest, { borderLeftColor: c.accent }]}>{children}</View>;
}
/** 已展開的標題列樣式：淡綠底＋綠框（和 `FoldNest` 的直線同色）。 */
export function foldHeadOpen(c: { accent: string; accentSoft: string }) {
  return { backgroundColor: c.accentSoft, borderColor: c.accent, borderWidth: 2 };
}

const styles = StyleSheet.create({
  nest: { borderLeftWidth: 3, marginLeft: space.sm, paddingLeft: space.sm, gap: space.sm },
  card: { borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 56 },
  body: { gap: space.md, paddingBottom: space.md },
});
