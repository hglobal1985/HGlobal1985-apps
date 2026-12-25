/** 一門課全部的留言（/course/88/comments）：通知點進來會捲到那一則；輸入框固定在最下面。 */
import { useLocalSearchParams } from "expo-router";
import type { CommentRow } from "@shared/watch/comments.ts";
import type { CoursePage } from "@shared/watch/course.ts";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { ErrorView, Screen, SkeletonRows } from "@kit/ui";
import { paintCount, seekTo, spotFor } from "@/features/play/course/talk.ts";
import { useTalkParts } from "./talk/talk.tsx";

export default function CommentsPage() {
  const { id = "", focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const { data, fail, reload } = useApi<CoursePage>(`/courses/${encodeURIComponent(id)}`);
  if (data) return <Inside page={data} focus={focus} />;
  return (
    <Screen title="留言" up="/find">
      {fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={4} />}
    </Screen>
  );
}
function Inside({ page, focus }: { page: CoursePage; focus?: string }) {
  const { card } = page;
  const seek = seekTo(card.id);
  const { input, list, n } = useTalkParts({
    of: { course: card.id }, focus, to: card.gate.open ? spotFor(card, null) : null, why: card.gate.open ? undefined : "報名開通後就可以看留言",
    // 先開始播，再回課程頁：影片會接著在那一頁的上面播。
    onSeek: (r: CommentRow) => {
      seek(r);
      go(card.path, "back");
    },
    onCount: paintCount(card.id),
  });
  return (
    <Screen title={n ? `留言 ${n}` : "留言"} subtitle={card.title} up={card.path} footer={input}>
      {list}
    </Screen>
  );
}
