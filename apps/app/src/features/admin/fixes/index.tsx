/** 改錯字審核：會員幫忙改的逐字稿。一眼看出改了哪幾個字，採用、不採用按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { refresh, useApi, useMore } from "@kit/data";
import { useLayout } from "@kit/theme";
import { EmptyState, ErrorView, lazyPart, List, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { SpeechFixRow } from "@shared/speech.ts";
import { AdminScreen } from "../screen.tsx";
import { FixCard } from "./card.tsx";
import { FIXES } from "./part.ts";

const ChangeSheet = lazyPart(() => import("./change-sheet"));
type Got = { items: SpeechFixRow[]; next: string | null; waiting: number };
export default function Fixes() {
  const { width } = useLayout();
  const [tab, setTab] = useState<"wait" | "all">("wait");
  const [open, setOpen] = useState<SpeechFixRow | null>(null);
  const { items, first, more, loading, fail, reload } = useMore<SpeechFixRow, Got>(`${FIXES}?state=${tab}`, { fresh: 0 });
  // 上面分頁的數字不要因為切到「處理過的」就不見。
  const { data: head } = useApi<Got>(`${FIXES}?state=wait`, { fresh: 0 });
  const waiting = head?.waiting ?? first?.waiting ?? 0;
  return (
    <AdminScreen code="fixes" count={waiting} onRefresh={() => refresh(FIXES)}>
      <SegmentTabs
        options={[
          { key: "wait", label: waiting ? `等我看的 ${waiting}` : "等我看的" },
          { key: "all", label: "全部紀錄" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {loading && !items.length ? (
        <SkeletonRows />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <List
          items={items}
          keyOf={(r) => r.id}
          rowHeight={260}
          gap={12}
          columns={width >= 1000 ? 2 : 1}
          more={more}
          render={(r) => <FixCard r={r} onChange={() => setOpen(r)} />}
          empty={<EmptyState icon="checkmark-done" title={tab === "wait" ? "都看過了" : "還沒有人改過錯字"} body={tab === "wait" ? "有人幫忙改錯字時，會出現在這裡和「今天」。" : "看課程的人可以在逐字稿按「幫忙改錯字」。"} />}
        />
      )}
      {open ? <ChangeSheet r={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
