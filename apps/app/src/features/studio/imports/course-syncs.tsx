/** 課程設定裡：這張卡有哪些播放清單、資料夾會自動加新的進來。 */
import { useState } from "react";
import { errorText, useApi } from "@kit/data";
import { BottomSheet, SheetRow, SkeletonRows } from "@kit/ui";
import type { SyncRow } from "@shared/imports.ts";
import { useDesk } from "../desk.ts";
import { Hint } from "../parts.tsx";
import { SyncCard } from "./sync-card.tsx";

export function CourseSyncs() {
  const desk = useDesk();
  const { can } = desk.course.use();
  const { data, fail } = useApi<{ items: SyncRow[] }>(desk.fresh || !can.materials ? null : `/imports/courses/${desk.id}`, { fresh: 60 });
  const [open, setOpen] = useState(false);
  if (desk.fresh || !can.materials) return null;
  const n = data?.items.length ?? 0;
  return (
    <>
      <SheetRow icon="ph-arrows-clockwise-bold" title="自動加進來的" subtitle={n ? "播放清單、雲端資料夾有新的就自動加" : "按「＋」貼播放清單的網址，就可以設成自動加新的"} count={n || null} chevron onPress={() => setOpen(true)} />
      {open ? (
        <BottomSheet title="自動加進來的" subtitle="有新的就自動加；你刪掉的不會再加回來" tall onClose={() => setOpen(false)}>
          {!data ? fail ? <Hint>{errorText(fail)}</Hint> : <SkeletonRows /> : n ? data.items.map((x) => <SyncCard key={x.id} x={x} onChanged={() => void desk.reload()} />) : <Hint>這張卡還沒有。按每一區的「＋」，貼上 YouTube 或乾淨世界的播放清單、Google 雲端資料夾，加進來的時候就可以設成每週自動檢查。</Hint>}
        </BottomSheet>
      ) : null}
    </>
  );
}
