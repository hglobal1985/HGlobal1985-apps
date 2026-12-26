/** 訂閱的人：最新的在前面，按了到他的個人頁。「我的」、個人頁、中心和系列頁都可以用。 */
import { useApi, withQuery } from "@kit/data";
import { BottomSheet, EmptyState, ErrorView, PersonRow, SkeletonRows, Text } from "@kit/ui";
import type { Followers } from "@shared/walk/me.ts";

export default function FansSheet({ kind = "channel", id, title = "訂閱我的人", onClose }: { kind?: "channel" | "center" | "series" | "brand" | "course"; id: string; title?: string; onClose: () => void }) {
  const { data, fail, reload } = useApi<Followers>(withQuery("/followers", { kind, id }));
  return (
    <BottomSheet title={title} subtitle={data?.n ? `${data.n} 位` : undefined} tall onClose={onClose}>
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <SkeletonRows count={6} />
      ) : data.items.length ? (
        <>
          {data.items.map((p) => (
            <PersonRow key={p.id} person={p} />
          ))}
          {data.n > data.items.length ? (
            <Text variant="caption" tone="muted" center>
              只列最近的 {data.items.length} 位
            </Text>
          ) : null}
        </>
      ) : (
        <EmptyState compact icon="people-outline" title="還沒有人訂閱" body="把個人頁分享出去，朋友訂閱以後會出現在這裡。" />
      )}
    </BottomSheet>
  );
}
