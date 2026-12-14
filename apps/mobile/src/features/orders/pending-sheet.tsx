import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import type { Order } from "@/api/client";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, LoadingLadybug } from "@/ui";
import { Button } from "@/ui/button";
import { BottomSheet } from "@/ui/bottom-sheet";

/**
 * 「報名審核中（點擊查看）」的上拉選單（杜杜龍 2026-12-14：永久移除「報名明細」頁，改成這個面板）：
 * 只顯示「課程原價」與「審核窗口人員」，沒有留言功能。
 */
export function PendingSheet({ orderId, priceTwd, reviewDesk, onClose }: { orderId: string | null; priceTwd: number; reviewDesk?: string; onClose: () => void }) {
  const { c } = useTheme();
  const order = useApi<Order>(orderId ? `/orders/${orderId}` : null);
  const reviewers = order.data?.reviewers?.length ? order.data.reviewers.join("、") : reviewDesk || (order.loading ? "" : "總部（尚未指定）");
  const row = (icon: "pricetag-outline" | "shield-checkmark-outline", label: string, value: string | null) => (
    <View style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
      <Ionicons name={icon} size={22} color={c.accentText} />
      <AppText variant="callout" tone="muted">
        {label}
      </AppText>
      {value === null ? <LoadingLadybug /> : <AppText variant="headline" style={{ flex: 1 }}>{value}</AppText>}
    </View>
  );
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">報名審核中</AppText>
      {row("pricetag-outline", "課程原價", priceTwd ? `${priceTwd.toLocaleString()} 元` : "免費")}
      {row("shield-checkmark-outline", "審核窗口人員", reviewers || null)}
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap", borderWidth: 1, borderRadius: radius.md, padding: space.md },
});
