/** 留言區：課程頁、完整留言頁、短影音和影片的面板都用這一份。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { clock } from "@shared/time.ts";
import type { CommentRow, CommentSort } from "@shared/watch/comments.ts";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, List, SkeletonRows, Text } from "@kit/ui";
import { TalkInput, useStart } from "./input.tsx";
import { type RowTools, TalkRow, useFocusRow } from "./row.tsx";
import { type TalkAt, type TalkOf, useTalk } from "./use-talk.ts";

export type TalkProps = {
  of: TalkOf;
  /** 新的留言留在哪裡、那裡叫什麼；null＝現在不能留言，why 是原因。 */
  to: (TalkAt & { title?: string }) | null;
  why?: string;
  /** 影片現在第幾秒（raw 影片原始、shown 從這一段的開頭算）；沒在播是 null。 */
  when?: () => { raw: number; shown: number } | null;
  onSeek?: (r: CommentRow) => void;
  focus?: string;
  /** 只先顯示幾則，按「看全部」去完整的留言頁。 */
  first?: number;
  onAll?: () => void;
  /** 輸入框上面放一排常用的表情（短影音）。 */
  faces?: boolean;
  /** 多了一則、少了一則（讓外面的數字跟著變）。 */
  onCount?: (n: number, at: TalkAt) => void;
};
export type TalkParts = { input: ReactNode; list: ReactNode; n: number };

/** 輸入框和清單分開給：頁面可以把輸入框固定在最下面。 */
export function useTalkParts({ of, to, why, when, onSeek, focus, first, onAll, faces, onCount }: TalkProps): TalkParts {
  const { sp } = useTheme();
  const [sort, setSort] = useState<CommentSort>("new");
  const talk = useTalk(of, { sort, size: first ?? 20, focus });
  const start = useStart(when);
  useFocusRow(focus, talk.items.length > 0);
  const course = "course" in of;
  const tools: RowTools = {
    talk, focus, onSeek, tellLesson: course,
    // 回覆跟著主留言留在同一個地方。
    at: (r) => ({ ...r.spot, lesson: r.on?.lesson || null }),
  };
  const input = to ? (
    <View style={{ gap: sp(4) }}>
      {to.title ? (
        <Text variant="caption" tone="muted" lines={1}>
          {`留在「${to.title}」${start.at ? ` ${clock(start.at.shown)}` : ""}`}
        </Text>
      ) : null}
      <TalkInput
        at={to}
        placeholder={faces ? "寫下你的收穫" : "寫下你的收穫，打 @ 可以提到別人"}
        faces={faces}
        onStart={start.start}
        onSend={async (body, name) => {
          const { n } = await talk.send({ kind: to.kind, id: to.id, lesson: to.lesson, body, sec: start.at?.raw ?? null, name: name || undefined });
          start.clear();
          onCount?.(n, to);
        }}
      />
    </View>
  ) : why ? (
    <Text variant="callout" tone="muted" center>
      {why}
    </Text>
  ) : null;
  const list = (
    <View style={{ gap: sp(10) }}>
      {talk.items.length > 1 ? <Chips<CommentSort> options={[{ key: "new", label: "最新" }, { key: "top", label: "最多讚" }]} value={sort} onChange={setSort} /> : null}
      {talk.loading ? <SkeletonRows count={2} /> : null}
      {talk.error ? <ErrorView compact fail={talk.fail!} onRetry={() => void talk.reload()} /> : null}
      {to && talk.first && !talk.items.length ? <EmptyState compact icon="ph-chat-circle" title="還沒有人留言" body="第一個說說你的收穫吧" /> : null}
      <List items={first ? talk.items.slice(0, first) : talk.items} keyOf={(r) => r.id} gap={sp(10)} rowHeight={120} more={onAll ? null : talk.more} render={(r) => <TalkRow row={r} tools={tools} />} />
      {onAll && talk.n > (first ?? 0) ? <Button variant="secondary" fullWidth label={`看全部 ${talk.n} 則留言`} onPress={onAll} /> : null}
    </View>
  );
  return { input, list, n: talk.n };
}
export function Talk(p: TalkProps) {
  const { sp } = useTheme();
  const { input, list } = useTalkParts(p);
  return (
    <View style={{ gap: sp(12) }}>
      {input}
      {list}
    </View>
  );
}
