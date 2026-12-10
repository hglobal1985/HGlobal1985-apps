import { Pressable, StyleSheet, View } from "react-native";
import { applicantLabel, type Order } from "@/api/client";
import { dateTime, ntd, orderStatus, payMethodLabel } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Card, Pill } from "@/ui";

/**
 * 報名紀錄卡。plain＝簡潔版（「我」頁的報名紀錄清單，杜杜龍 2026-12-07）：不顯示報名編號與付款代碼、只留日期；
 * 點進去的報名摘要與明細頁照常顯示編號與付款代碼（匯款時要用）。
 * plain 也是「相粘的清單列」（杜杜龍 2026-12-10：參考學習中，不要一張一張分開）：外層由呼叫端包一張 `Card style={LIST_CARD}`，每列只有下框線。
 */
export function OrderCard({ order, onPress, showMember, plain }: { order: Order; onPress?: () => void; showMember?: boolean; plain?: boolean }) {
  const { c } = useTheme();
  const s = orderStatus(order);
  const label = plain ? `${order.items.map((i) => i.title).join("、")}，${s.label}` : `報名 ${order.id}，${s.label}`;
  const Wrap = ({ children }: { children: React.ReactNode }) =>
    plain ? (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, { borderBottomColor: c.border }, pressed && { opacity: 0.7 }]}>
        {children}
      </Pressable>
    ) : (
      <Card onPress={onPress} accessibilityLabel={label}>
        {children}
      </Card>
    );
  return (
    <Wrap>
      <View style={styles.head}>
        <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
          {plain ? dateTime(order.createdAt) : `${order.id}${order.payRef ? `·付款代碼 ${order.payRef}` : ""}·${dateTime(order.createdAt)}`}
        </AppText>
        <Pill label={s.label} tone={s.tone} />
      </View>
      {showMember ? (
        <View style={styles.head}>
          <AppText variant="headline">{applicantLabel(order.legalName, order.memberName)}</AppText>
          {order.memberSub ? <AppText variant="caption" tone="muted" selectable>會員 ID：{order.memberSub}</AppText> : null}
          {order.centerLabel ? <Pill label={order.centerLabel} tone="accent" /> : null}
          {!order.hglobal ? <Pill label="非寰宇系統" tone="warning" /> : null}
        </View>
      ) : null}
      {!showMember && !plain && order.payRef && order.status === "pending" ? (
        <AppText variant="callout" tone="warning">
          匯款時請在備註填寫付款代碼：{order.payRef}（窗口用代碼核對款項）
        </AppText>
      ) : null}
      {order.items.map((i) => (
        <View key={i.courseId} style={styles.head}>
          <AppText style={{ flex: 1 }}>{i.title}</AppText>
          <AppText tone="muted">{i.priceTwd ? ntd(i.priceTwd) : "免費"}</AppText>
        </View>
      ))}
      {order.joinMethod === "invite" ? (
        <AppText variant="callout" tone="muted">
          報名方式：邀請碼加入（免審核）
        </AppText>
      ) : order.joinMethod === "invite_request" && order.status === "pending" ? (
        <AppText variant="callout" tone="muted">
          報名方式：指定邀請制申請（無邀請碼，人工審核中）
        </AppText>
      ) : order.payMethod && order.payMethod !== "free" ? (
        <AppText variant="callout" tone="muted">
          實收 {ntd(order.paidTwd ?? 0)}（{payMethodLabel[order.payMethod]}）{order.collectorName ? `・收款人 ${order.collectorName}` : ""}{order.reconciledAt ? "・已對帳" : ""}
        </AppText>
      ) : null}
      {order.rejectReason && order.status !== "opened" ? <AppText tone={order.status === "rejected" ? "danger" : "muted"}>原因：{order.rejectReason}</AppText> : null}
    </Wrap>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  row: { gap: space.xs, paddingVertical: space.sm, paddingHorizontal: space.xs, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
});
