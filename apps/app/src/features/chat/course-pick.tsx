/** 傳課程、教材：搜尋後勾選，送出的是它的網址（對方點了直接在 App 裡打開）。mine＝我的上台。 */
import { useState } from "react";
import { useApi, withQuery } from "@kit/data";
import { useViewer } from "@kit/session";
import { EmptyState, ErrorView, Field, fullUrl, List, SkeletonRows } from "@kit/ui";
import type { SearchPage } from "@shared/walk/search.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { useLate } from "./late.ts";
import { sendText } from "./outbox.ts";
import { PickRow, PickSheet } from "./pick-rows.tsx";
import type { At } from "./send-files.ts";

export default function CoursePick({ mine, at, onClose, onSent }: { mine: boolean; at: At; onClose: () => void; onSent: () => void }) {
  const viewer = useViewer();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Tile[]>([]);
  const typed = useLate(text.trim());
  // 「我的上台」：用自己的名字找自己分享過的教材。
  const q = mine ? (viewer?.name ?? "") : typed;
  const { data, fail, loading, reload } = useApi<SearchPage>(q ? withQuery("/search", { q }) : null, { keep: true });
  const all = (data?.groups ?? []).filter((g) => g.kind === "lesson" || (!mine && g.kind === "course")).flatMap((g) => g.items);
  const tiles = mine && typed ? all.filter((t) => t.title.includes(typed)) : all;
  const send = () => {
    for (const t of picked) sendText(at, `${t.title}\n${fullUrl(t.path)}`);
    onSent();
  };
  return (
    <PickSheet title={mine ? "我的上台" : "課程教材"} n={picked.length} onSend={send} onClose={onClose}>
      <Field kind="search" icon="search" placeholder={mine ? "找我的上台" : "課程、教材的名字"} value={text} onChange={setText} autoFocus={!mine} />
      {!q ? (
        <EmptyState compact icon="book-outline" title="打課程或教材的名字來找" />
      ) : fail && !data ? (
        <ErrorView compact fail={fail} onRetry={() => void reload()} />
      ) : loading ? (
        <SkeletonRows count={5} />
      ) : (
        <List
          items={tiles}
          keyOf={(t) => `${t.kind}${t.id}`}
          rowHeight={64}
          empty={<EmptyState compact icon="search" title={mine ? "還沒有上台的教材" : `找不到「${q}」`} />}
          render={(t) => <PickRow title={t.title} sub={t.sub} pic={t.pic?.src} icon="book-outline" on={picked.some((x) => x.path === t.path)} onPress={() => setPicked((l) => (l.some((x) => x.path === t.path) ? l.filter((x) => x.path !== t.path) : [...l, t].slice(-20)))} />}
        />
      )}
    </PickSheet>
  );
}
