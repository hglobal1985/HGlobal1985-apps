import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Row = { id: string; kind: "brand" | "cat"; name: string; source: string; byName: string; status: "pending" | "approved" | "rejected"; createdAt: number };
const STATUS = { pending: "待審核", approved: "已通過", rejected: "未通過" } as const;

/**
 * 設定 › 標籤申請（杜杜龍 2026-12-21）：不是超級管理員的管理員在「這個檔案貼哪些標籤？」申請新增標籤，
 * 超級管理員在這裡按「通過」（馬上新增這個標籤）或「不通過」；申請人都會收到通知（聊天的「系統」）。
 */
export default function TagRequestsScreen() {
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/tag-requests");
  const res = useApi<Row[]>(can ? "/admin/tag-requests" : null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以審核標籤申請" />
      </Screen>
    );
  if (!res.data) return <LoadingView />;
  const decide = async (r: Row, approve: boolean) => {
    setBusy(r.id);
    try {
      await api("POST", `/admin/tag-requests/${r.id}`, { approve });
      flashText(approve ? `已新增「${r.name}」並通知申請人` : "已通知申請人沒有通過");
      res.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">管理員在貼標籤面板申請的新標籤。按「通過」會馬上新增，申請人就能選它。</AppText>
      {res.data.length === 0 ? (
        <EmptyState icon="pricetags-outline" title="目前沒有標籤申請" />
      ) : (
        res.data.map((r) => (
          <Card key={r.id}>
            <View style={{ gap: space.xs }}>
              <AppText variant="headline">{r.kind === "cat" ? "分類" : "品牌"}「{r.name}」</AppText>
              <AppText variant="callout" tone="muted">申請人：{r.byName || "管理員"}　{STATUS[r.status]}</AppText>
              {r.source ? <AppText variant="callout" tone="muted">教材來源：{r.source}</AppText> : null}
              <AppText variant="caption" tone="muted">{new Date(r.createdAt).toLocaleString("zh-TW")}</AppText>
              {r.status === "pending" ? (
                <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.xs }}>
                  <View style={{ flex: 1 }}><Button variant="cancel" label="不通過" disabled={busy === r.id} onPress={() => void decide(r, false)} fullWidth /></View>
                  <View style={{ flex: 1 }}><Button label="通過" disabled={busy === r.id} onPress={() => void decide(r, true)} fullWidth /></View>
                </View>
              ) : null}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}
