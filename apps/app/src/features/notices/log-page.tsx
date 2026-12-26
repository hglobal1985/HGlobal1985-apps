/** 發送紀錄：我上架課程、新增教材、發布課表時，通知了多少人（不再另外通知自己）。超級管理員看得到全部。 */
import { useMore } from "@kit/data";
import { useSession } from "@kit/session";
import { Card, EmptyState, ErrorView, List, ListRow, LoadingRow, LoginPrompt, Screen, SkeletonRows } from "@kit/ui";
import type { NoticeSent } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";

export default function SentLog() {
  const { state } = useSession();
  const { items, more, loadingMore, error, fail, reload } = useMore<NoticeSent>(state === "guest" ? null : "/notices/log");
  return (
    <Screen title="發送紀錄" up="/me/settings/notices" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後就能看發送紀錄" />
      ) : items?.length === 0 ? (
        <EmptyState icon="paper-plane-outline" title="還沒有發送紀錄" body="上架新課程、新增教材、發布課表時，通知了多少人會記在這裡。" />
      ) : items ? (
        <Card gap={0}>
          <List
            items={items}
            keyOf={(x) => x.id}
            rowHeight={84}
            more={more}
            footer={loadingMore ? <LoadingRow /> : null}
            render={(x, i) => (
              <ListRow
                title={x.title}
                subtitle={`通知了 ${x.sent} 人${x.more ? `，後來又更新 ${x.more} 次（沒有重複通知）` : ""}`}
                note={[agoText(x.at), x.by].filter(Boolean).join("・")}
                href={x.link || undefined}
                line={i < items.length - 1}
              />
            )}
          />
        </Card>
      ) : fail ? (
        <ErrorView fail={fail} message={error ?? undefined} onRetry={() => void reload()} />
      ) : (
        <SkeletonRows count={6} />
      )}
    </Screen>
  );
}
