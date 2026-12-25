/** 匯入：全站每一份播放清單、雲端資料夾、網頁檔案，自動加進哪張卡、上次的結果。 */
import { useState } from "react";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useLayout } from "@kit/theme";
import { Button, CardGrid, EmptyState, ErrorView, Field, flashText, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import { SYNC_KINDS, type SyncKind, type SyncRow } from "@shared/imports.ts";
import { norm } from "@shared/text.ts";
import { SyncCard } from "../../studio/imports/sync-card.tsx";
import { AdminScreen } from "../screen.tsx";

const NewSync = lazyPart(() => import("../../studio/imports/new-sync"));
const PATH = "/imports/syncs";
type Tab = "all" | "bad" | SyncKind;
export default function Imports() {
  const { data, fail, loading, reload } = useApi<{ items: SyncRow[] }>(PATH, { fresh: 0 });
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [add, setAdd] = useState(false);
  const { large } = useLayout();
  const all = data?.items ?? [];
  const bad = all.filter((x) => x.last && !x.last.ok);
  const word = norm(q);
  const list = all.filter((x) => (tab === "all" || (tab === "bad" ? !!x.last && !x.last.ok : x.kind === tab)) && (!word || norm(`${x.label}${x.course?.title ?? ""}${x.block?.title ?? ""}`).includes(word)));
  // 移動時跳過沒有顯示出來的（正在篩選），看到的順序就是結果。
  const step = (id: string, by: -1 | 1) => {
    const other = list[list.findIndex((x) => x.id === id) + by];
    if (!other) return;
    const ids = all.map((x) => x.id).filter((x) => x !== id);
    ids.splice(ids.indexOf(other.id) + (by > 0 ? 1 : 0), 0, id);
    const at = new Map(ids.map((x, i) => [x, i]));
    void mutate<{ items: SyncRow[] }>(PATH, (d) => ({ items: [...d.items].sort((a, b) => at.get(a.id)! - at.get(b.id)!) }), () => api("PUT", `${PATH}/order`, { ids })).catch((e) => flashText(errorText(e), "bad"));
  };
  const plus = <Button fullWidth={!large} icon="ph-plus-bold" label="新增匯入" onPress={() => setAdd(true)} />;
  const tabs = [{ key: "all" as Tab, label: "全部", n: all.length }, { key: "bad" as Tab, label: "讀不到", n: bad.length }, ...(Object.keys(SYNC_KINDS) as SyncKind[]).map((k) => ({ key: k as Tab, label: SYNC_KINDS[k].label, n: all.filter((x) => x.kind === k).length }))].filter((t) => t.key === "all" || t.n);
  return (
    <AdminScreen code="imports" count={bad.length || undefined} onRefresh={reload} right={large ? plus : undefined} footer={large ? undefined : plus}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : all.length ? (
        <>
          {all.length > 6 ? <Field kind="search" value={q} onChange={setQ} placeholder="找名稱或課程" /> : null}
          {tabs.length > 2 ? <SegmentTabs options={tabs.map((t) => ({ key: t.key, label: `${t.label} ${t.n}` }))} value={tab} onChange={setTab} /> : null}
          <CardGrid min={320} max={3}>
            {list.map((x) => (
              <SyncCard key={x.id} x={x} onStep={list.length > 1 ? (by) => step(x.id, by) : undefined} showCourse onChanged={() => void refresh("/courses", "/find", "/series")} />
            ))}
          </CardGrid>
          {list.length ? null : <EmptyState icon="search-outline" title="沒有符合的" body="換個字，或切回「全部」。" />}
        </>
      ) : (
        <EmptyState icon="ph-download-simple" title="還沒有自動匯入" body="貼上播放清單、雲端資料夾或放檔案的網頁，之後有新的就會自動加進你指定的課程。" />
      )}
      {add ? <NewSync onClose={() => setAdd(false)} /> : null}
    </AdminScreen>
  );
}
