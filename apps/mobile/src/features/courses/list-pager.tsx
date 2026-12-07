import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText } from "@/ui";

/**
 * 課程頁清單的分頁（杜杜龍 2026-12-07：一頁 20 個，超過要手動按「下一頁」；換頁後捲回清單最上面）。
 * 「列表」（章節列）與「人物」共用，改一處兩邊一致。資料換了（篩選、搜尋、分類改變）自動回到第 1 頁。
 * 用法：const pg = usePaged(items, "chapter-list-top")；畫 pg.shown，清單最上面放 <View nativeID={topId} />，最下面放 <ListPager {...pg} />。
 */
export const PAGE_SIZE = 20;
export function usePaged<T>(items: T[], topId: string, keyOf: (x: T) => string) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const listKey = `${items.length}:${items[0] ? keyOf(items[0]) : ""}:${items.length ? keyOf(items[items.length - 1]!) : ""}`;
  useEffect(() => setPage(0), [listKey]);
  const cur = Math.min(page, pages - 1);
  const go = (p: number) => {
    setPage(p);
    if (Platform.OS === "web" && typeof document !== "undefined") document.getElementById(topId)?.scrollIntoView({ block: "start" });
  };
  return { cur, pages, go, shown: items.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE) };
}

/** 上一頁／目前頁數／下一頁（只有一頁時不顯示）。 */
export function ListPager({ cur, pages, go }: { cur: number; pages: number; go: (p: number) => void }) {
  const { c } = useTheme();
  if (pages <= 1) return null;
  return (
    <View style={styles.pager}>
      <Pressable disabled={cur === 0} onPress={() => go(cur - 1)} accessibilityRole="button" accessibilityLabel="上一頁" style={[styles.pageBtn, { borderColor: c.border, backgroundColor: c.surface, opacity: cur === 0 ? 0.35 : 1 }]}>
        <Ionicons name="chevron-back" size={20} color={c.text} />
        <AppText style={{ fontWeight: "700" }}>上一頁</AppText>
      </Pressable>
      <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
        {cur + 1}／{pages} 頁
      </AppText>
      <Pressable disabled={cur >= pages - 1} onPress={() => go(cur + 1)} accessibilityRole="button" accessibilityLabel="下一頁" style={[styles.pageBtn, { borderColor: c.accent, backgroundColor: c.accent, opacity: cur >= pages - 1 ? 0.35 : 1 }]}>
        <AppText style={{ fontWeight: "700", color: c.textOnAccent }}>下一頁</AppText>
        <Ionicons name="chevron-forward" size={20} color={c.textOnAccent} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, marginTop: space.xs, marginBottom: space.md },
  pageBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md },
});
