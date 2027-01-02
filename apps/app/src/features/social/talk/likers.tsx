/** 誰說讚：會員一個一個列，訪客只有人數。 */
import { withQuery, useApi } from "@kit/data";
import type { Likers } from "@shared/watch/comments.ts";
import { BottomSheet, EmptyState, ErrorView, List, PersonRow, SkeletonRows, Text } from "@kit/ui";

export function LikersSheet({ kind, id, onClose }: { kind: "play" | "clip" | "file" | "comment"; id: string; onClose: () => void }) {
  const { data, loading, fail, reload } = useApi<Likers>(withQuery("/likers", { kind, id }), { fresh: 0 });
  return (
    <BottomSheet title="誰說讚" subtitle={data?.n ? `${data.n} 個讚` : undefined} onClose={onClose}>
      {loading ? <SkeletonRows count={3} /> : null}
      {fail && !data ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : null}
      {data && !data.n ? <EmptyState compact icon="ph-thumbs-up" title="還沒有人說讚" /> : null}
      <List items={data?.items ?? []} keyOf={(x) => x.id} rowHeight={64} render={(x) => <PersonRow person={{ name: x.name, avatar: x.avatar }} sub={x.note} link={!!x.href} />} />
      {data?.guests ? (
        <Text tone="muted" center>
          {data.items.length ? `還有 ${data.guests} 位訪客` : `${data.guests} 位訪客`}
        </Text>
      ) : null}
    </BottomSheet>
  );
}
