/** 切頭尾：AI 找好的開頭和結尾，看過按「發布」才切；五秒內可以復原，之後也隨時可以放回整支。 */
import { useState } from "react";
import { refresh, useApi, useMore } from "@kit/data";
import { useLayout } from "@kit/theme";
import { EmptyState, ErrorView, lazyPart, List, SegmentTabs, SkeletonRows } from "@kit/ui";
import { TRIM_RULES, type TrimList, type TrimRow, type TrimTab } from "@shared/trims.ts";
import { AdminScreen } from "../screen.tsx";
import { TrimCard } from "./card.tsx";
import { TRIMS } from "./part.ts";

const AdjustSheet = lazyPart(() => import("./adjust-sheet"));
const EMPTY: Record<TrimTab, { title: string; body: string }> = {
  wait: { title: "都看過了", body: "AI 找到新的，會出現在這裡。" },
  done: { title: "還沒有切過", body: "按「發布」的會在這裡，隨時可以再調或放回整支。" },
  keep: { title: "還沒有", body: "頭尾都不用切的影片會在這裡。" },
};
export default function Trims() {
  const { width } = useLayout();
  const [tab, setTab] = useState<TrimTab>("wait");
  const [open, setOpen] = useState<TrimRow | null>(null);
  const { items, first, more, loading, fail, reload } = useMore<TrimRow, TrimList>(`${TRIMS}?state=${tab}`, { fresh: 0 });
  const { data: head } = useApi<TrimList>(`${TRIMS}?state=wait`, { fresh: 0 });
  const waiting = head?.waiting ?? first?.waiting ?? 0;
  return (
    <AdminScreen code="trims" count={waiting} onRefresh={() => refresh(TRIMS)}>
      <SegmentTabs
        options={[
          { key: "wait", label: "等我看的", count: waiting },
          { key: "done", label: "切好的" },
          { key: "keep", label: "不用切" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {loading && !items.length ? (
        <SkeletonRows />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List items={items} keyOf={(r) => r.id} rowHeight={380} gap={12} columns={width >= 1000 ? 2 : 1} more={more} render={(r) => <TrimCard r={r} onAdjust={() => setOpen(r)} />} empty={<EmptyState icon="checkmark-done" {...EMPTY[tab]} />} />
      )}
      {open ? <AdjustSheet r={open} pad={first?.pad ?? head?.pad ?? TRIM_RULES.pad} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
