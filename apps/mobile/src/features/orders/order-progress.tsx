import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { Pressable, StyleSheet, View } from "react-native";
import type { Order } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Card } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Step = { label: string; state: "done" | "now" | "todo" | "warn" };

/** 報名進度的每一步（杜杜龍 2026-12-06 通知重新規劃第 2 階段）。付費：已報名 → 繳費回報 → 窗口核對 → 已開通；免費申請：已報名 → 等待審核 → 已開通。 */
function stepsOf(o: Order): Step[] {
  const opened = o.status === "opened";
  if (!o.totalTwd) return [{ label: "已報名", state: "done" }, { label: o.deferred ? "需補件" : "等待審核", state: opened ? "done" : o.deferred ? "warn" : "now" }, { label: "已開通", state: opened ? "done" : "todo" }];
  const reported = !!o.payments?.length;
  return [
    { label: "已報名", state: "done" },
    { label: reported || opened ? "已回報繳費" : "繳費・回報", state: reported || opened ? "done" : "now" },
    { label: o.deferred ? "需補件" : "窗口核對", state: opened ? "done" : o.deferred ? "warn" : reported ? "now" : "todo" },
    { label: "已開通", state: opened ? "done" : "todo" },
  ];
}

/** 報名進度條：一眼看出卡在哪一步（只在審核中與已開通時顯示）。 */
export function OrderSteps({ order }: { order: Order }) {
  const { c } = useTheme();
  if (order.status === "rejected") return null;
  const steps = stepsOf(order);
  const color = (s: Step) => (s.state === "done" ? c.accent : s.state === "warn" ? c.danger : s.state === "now" ? c.warning : c.border);
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">報名進度</AppText>
      <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={`報名進度：${steps.map((s) => `${s.label}${s.state === "done" ? "（完成）" : s.state === "now" || s.state === "warn" ? "（目前）" : ""}`).join("、")}`}>
        {steps.map((s, i) => (
          <View key={s.label} style={styles.step}>
            <View style={styles.dotRow}>
              <View style={[styles.line, { backgroundColor: i === 0 ? "transparent" : color(steps[i - 1]!) === c.accent && s.state !== "todo" ? c.accent : c.border }]} />
              <View style={[styles.dot, { borderColor: color(s), backgroundColor: s.state === "done" ? c.accent : c.surface }]}>
                {s.state === "done" ? <Ionicons name="checkmark" size={18} color={c.textOnAccent} /> : s.state === "warn" ? <Ionicons name="alert" size={18} color={c.danger} /> : <AppText variant="caption" style={{ fontWeight: "800", color: s.state === "now" ? c.warning : c.textMuted }}>{i + 1}</AppText>}
              </View>
              <View style={[styles.line, { backgroundColor: i === steps.length - 1 ? "transparent" : s.state === "done" && steps[i + 1]!.state !== "todo" ? c.accent : c.border }]} />
            </View>
            <AppText variant="caption" style={{ textAlign: "center", fontWeight: s.state === "now" || s.state === "warn" ? "800" : "600", color: s.state === "todo" ? c.textMuted : s.state === "warn" ? c.danger : c.text }}>
              {s.label}
            </AppText>
          </View>
        ))}
      </View>
    </Card>
  );
}

function CopyRow({ label, value, big }: { label: string; value: string; big?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`複製${label}：${value}`}
      onPress={() => void Clipboard.setStringAsync(value).then(() => flashText(`已複製${label}`))}
      style={[styles.copyRow, { borderColor: c.border }]}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="caption" tone="muted">
          {label}
        </AppText>
        <AppText variant={big ? "title" : "headline"} selectable style={big ? { letterSpacing: 1 } : undefined}>
          {value}
        </AppText>
      </View>
      <View style={styles.copyTag}>
        <Ionicons name="copy-outline" size={18} color={c.accentText} />
        <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>
          複製
        </AppText>
      </View>
    </Pressable>
  );
}

/** 繳費方式（杜杜龍 2026-12-06 第 3、4 題）：審核群組設定的帳戶（學員中心那一份優先）、說明、課程備註、收費窗口。點一下就複製帳號。 */
export function PayInfoCard({ order }: { order: Order }) {
  if (order.status !== "pending" || !order.totalTwd) return null;
  const p = order.payInfo;
  const who = order.collectors?.length ? order.collectors.join("、") : "總部（尚未指定）";
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">繳費方式</AppText>
      {p?.account ? <CopyRow label="轉帳帳號" value={p.account} big /> : null}
      {p?.bank ? <CopyRow label="銀行（代碼）" value={p.bank} /> : null}
      {p?.holder ? <CopyRow label="戶名" value={p.holder} /> : null}
      {p?.note ? <AppText variant="callout">{p.note}</AppText> : null}
      {order.payNote ? <AppText variant="callout">{order.payNote}</AppText> : null}
      {!p && !order.payNote ? (
        <AppText variant="callout" tone="muted">
          這門課還沒有設定繳費帳戶，請直接向收費窗口繳費。
        </AppText>
      ) : null}
      <AppText variant="callout" tone="muted">
        收費窗口：{who}
      </AppText>
      <AppText variant="caption" tone="muted">
        繳費後在下方「回報繳費」填寫方式與金額，窗口核對後就會開通課程（不回報也可以，窗口會直接核對）。
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: "row" },
  step: { flex: 1, alignItems: "center", gap: 6 },
  dotRow: { flexDirection: "row", alignItems: "center", alignSelf: "stretch" },
  line: { flex: 1, height: 3, borderRadius: 2 },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2.5, alignItems: "center", justifyContent: "center" },
  copyRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch + 8, paddingHorizontal: space.md, paddingVertical: space.sm, borderWidth: 1, borderRadius: radius.md },
  copyTag: { flexDirection: "row", alignItems: "center", gap: 4 },
});
