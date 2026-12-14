import { router } from "expo-router";
import { Button } from "@/ui/button";
import { ScrollView, StyleSheet, View } from "react-native";
import type { Order } from "@/api/client";
import { OrderCard } from "@/features/orders/order-card";
import { space } from "@/theme/tokens";
import { AppText, SheetAction } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { afterSheetClose } from "@/lib/sheet-back";

/**
 * 報名紀錄點一筆：從下方彈出摘要（編號、狀態、課程）。報名明細頁已永久移除（杜杜龍 2026-12-14）：
 * 右上角「顯示全部」改成直接到那門課的課程頁。
 */
export function OrderSheet({ order, onClose }: { order: Order; onClose: () => void }) {
  const go = () => {
    onClose();
    afterSheetClose(() => router.push(`/course/${order.items[0]?.courseId ?? ""}`));
  };
  return (
    <BottomSheet onClose={onClose}>
      <View style={styles.head}>
        <AppText variant="headline" style={{ flex: 1 }}>
          報名摘要
        </AppText>
        <SheetAction onPress={go} accessibilityLabel="前往課程" />
      </View>
      <ScrollView style={{ maxHeight: 420 }}>
        <OrderCard order={order} />
      </ScrollView>
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ head: { flexDirection: "row", alignItems: "center", gap: space.md } });
