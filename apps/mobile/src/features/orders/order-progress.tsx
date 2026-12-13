import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import type { Order } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Card } from "@/ui";

type Step = { label: string; state: "done" | "now" | "todo" | "warn" };

/** 報名進度的每一步（2026-12-13 全站取消繳費）：已報名 → 等待審核（或需補件）→ 已開通。 */
function stepsOf(o: Order): Step[] {
  const opened = o.status === "opened";
  return [{ label: "已報名", state: "done" }, { label: o.deferred ? "需補件" : "等待審核", state: opened ? "done" : o.deferred ? "warn" : "now" }, { label: "已開通", state: opened ? "done" : "todo" }];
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

const styles = StyleSheet.create({
  steps: { flexDirection: "row" },
  step: { flex: 1, alignItems: "center", gap: 6 },
  dotRow: { flexDirection: "row", alignItems: "center", alignSelf: "stretch" },
  line: { flex: 1, height: 3, borderRadius: 2 },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2.5, alignItems: "center", justifyContent: "center" },
});
