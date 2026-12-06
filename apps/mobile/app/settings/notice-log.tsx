import { router, type Href } from "expo-router";
import type { NoticeLogItem } from "@/api/client";
import { dateTime } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { AppText, Card, EmptyState, ErrorView, LoadingView, Screen } from "@/ui";

/**
 * 發送紀錄（杜杜龍 2026-12-06 第 2 題）：取代以前「已送出〇〇通知」這種回報給自己的通知。
 * 上架新課程、新增章節／教材、課表上架、廣播公告時，通知了多少人都記在這裡；同一件事 6 小時內合併成一筆。超級管理員看得到全部。
 */
export default function NoticeLogScreen() {
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<NoticeLogItem[]>(member ? "/notice-log" : null);
  if (!member) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="請先登入" /></Screen>;
  return (
    <Screen header={false}>
      {loading && !data ? <LoadingView /> : null}
      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {data && !data.length ? <EmptyState icon="paper-plane-outline" title="還沒有發送紀錄" body="上架新課程、新增教材、發布公告時，通知了多少人會記在這裡。" /> : null}
      {data?.map((r) => (
        <Card key={r.id} onPress={r.link ? () => router.push(r.link as Href) : undefined} accessibilityLabel={`${r.title}，通知了 ${r.sent} 人`} style={{ gap: 4 }}>
          <AppText variant="headline">{r.title}</AppText>
          <AppText variant="callout" tone="muted">
            通知了 {r.sent} 人{r.merged ? `・6 小時內又更新 ${r.merged} 次（已合併，不重複通知）` : ""}
          </AppText>
          <AppText variant="caption" tone="muted">
            {dateTime(r.createdAt)}
            {member.role === "admin" && r.byName ? `・${r.byName}` : ""}
          </AppText>
        </Card>
      ))}
    </Screen>
  );
}
