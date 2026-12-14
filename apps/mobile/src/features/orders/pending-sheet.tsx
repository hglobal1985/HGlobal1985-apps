import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { PUSH_TEXT } from "@/features/push-switch";
import { trackFeature } from "@/lib/feature-track";
import { enablePush, pushState, type PushState } from "@/lib/web-push";
import { flashText } from "@/ui/flash-notice";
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
      <PushBar />
      <AppText variant="headline">報名審核中</AppText>
      {row("pricetag-outline", "課程原價", priceTwd ? `${priceTwd.toLocaleString()} 元` : "免費")}
      {row("shield-checkmark-outline", "審核窗口人員", reviewers || null)}
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/**
 * 還沒開手機通知時，面板最上方一整列很明顯的「開啟手機通知」（杜杜龍 2026-12-14）：深綠底白字，整列都可以按。
 * 已開啟、被封鎖、不支援的裝置不顯示；iPhone 還沒加入主畫面時，按了顯示怎麼加入。
 */
function PushBar() {
  const { c } = useTheme();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let alive = true;
    void pushState()
      .catch(() => "unsupported" as const)
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  if (state !== "off" && state !== "ios-needs-install") return null;
  const press = async () => {
    if (state === "ios-needs-install") return setMsg(PUSH_TEXT["ios-needs-install"]);
    setBusy(true);
    setMsg(null);
    try {
      const next = await enablePush();
      setState(next);
      if (next === "on") {
        trackFeature("push_enable");
        flashText("已開啟手機通知");
      } else setMsg(PUSH_TEXT[next]);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "開啟失敗，請稍後再試");
    }
    setBusy(false);
  };
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => void press()} disabled={busy} accessibilityRole="button" accessibilityLabel="開啟手機通知" style={[styles.push, { backgroundColor: c.accent, opacity: busy ? 0.6 : 1 }]}>
        <Ionicons name="notifications" size={26} color="#fff" />
        <View style={{ flex: 1 }}>
          <AppText variant="headline" style={{ color: "#fff" }}>
            {busy ? "開啟中…" : "按此開啟手機通知"}
          </AppText>
          <AppText variant="caption" style={{ color: "#fff", opacity: 0.9 }}>
            審核結果第一時間通知你
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={22} color="#fff" />
      </Pressable>
      {msg ? (
        <AppText variant="caption" tone="danger">
          {msg}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  push: { flexDirection: "row", alignItems: "center", gap: space.sm, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.md, minHeight: 64 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap", borderWidth: 1, borderRadius: radius.md, padding: space.md },
});
