import { View } from "react-native";
import type { NoticeHealth } from "@/api/client";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Card, ErrorView, NoticeBox } from "@/ui";
import { LoadingLadybug } from "@/ui/loading-ladybug";

const VENDOR: Record<string, string> = { apple: "iPhone／iPad／Safari", google: "安卓／Chrome", mozilla: "Firefox", windows: "Windows／Edge", other: "其他" };
const MAIL: Record<string, string> = { notice: "重要通知", task: "待辦提醒", digest: "每天一封", monthly: "每月學習報告" };

/** 最近 7 天送達狀況（通知寄送設定頁最上面；杜杜龍 2026-12-23）：幾個人開了通知、送到幾次、哪一種手機送不到。 */
export function DeliveryHealth() {
  const { data, error, reload } = useApi<NoticeHealth>("/admin/notice-health");
  if (!data) return <Card>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingLadybug />}</Card>;
  const ok = data.days.reduce((n, d) => n + d.ok, 0);
  const bad = data.days.reduce((n, d) => n + d.fail, 0);
  const rate = ok + bad ? Math.round((ok / (ok + bad)) * 100) : null;
  const off = Math.max(0, data.members - data.withDevice);
  const line = (a: string, b: string) => (
    <View key={a} style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
      <AppText variant="callout" style={{ flex: 1 }}>
        {a}
      </AppText>
      <AppText variant="callout" tone="muted">
        {b}
      </AppText>
    </View>
  );
  return (
    <Card style={{ gap: space.sm }}>
      <AppText variant="headline">{rate === null ? "最近 7 天還沒有送過手機通知" : `最近 7 天送達 ${rate}%（${ok} 次成功、${bad} 次失敗）`}</AppText>
      {line("開了手機通知的會員", `${data.withDevice}／${data.members} 位`)}
      {data.vendors.map((v) => line(VENDOR[v.vendor] ?? v.vendor, `${v.devices} 支・成功 ${v.ok}・失敗 ${v.fail}`))}
      {data.mails.map((m) => line(`Email：${MAIL[m.kind] ?? m.kind}`, `寄出 ${m.ok} 封${m.fail ? `・失敗 ${m.fail}` : ""}`))}
      {off > 0 ? <NoticeBox tone="info" text={`還有 ${off} 位會員沒有任何裝置開啟通知，他們的手機不會響，只在 App 裡看得到。從主畫面打開 App 時會自動請他開啟一次。`} /> : null}
    </Card>
  );
}
