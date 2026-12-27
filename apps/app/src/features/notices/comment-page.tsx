/** AI助理(網友留言)（/chat/comment）：有人留言、回覆、標記我。只能看，要回覆請按「前往查看」。 */
import { useMemo } from "react";
import { HelperFrame } from "@/features/chat/helper-frame.tsx";
import { useAway } from "@/shell/again.ts";
import { NoticeSettings, useNotices, useSealed } from "./said.tsx";
import { weave } from "./weave.ts";

export default function CommentPage() {
  useAway("chat", true);
  return useSealed("comment") ?? <Comment />;
}
function Comment() {
  const { rows, first, more, fail, reload } = useNotices("comment");
  const all = useMemo(() => (first ? weave(rows, [], false) : null), [rows, first]);
  return <HelperFrame kind="comment" rows={all} fail={fail} onRetry={() => void reload()} onTop={more ?? undefined} empty="目前沒有新的留言。有人留言、回覆或按讚，會在這裡告訴你。" note="這裡集中顯示留言，不能回覆；要回覆請按「前往查看」" right={<NoticeSettings />} />;
}
