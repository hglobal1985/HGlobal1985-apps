/**
 * 後台「課程檔案下載」（檔案庫）：有多少檔案、誰下載最多、標籤的圖示和短網址、可能重複的、回收桶、誰改了什麼。
 * 貼標籤、搬資料夾、改名、換內容這些整理的動作，直接在前台 /files 做，看得到成果。
 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { refresh, useApi } from "@kit/data";
import { ErrorView, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { DepotAdmin } from "@shared/depot.ts";
import { AdminScreen } from "../screen.tsx";
import { Changes } from "./changes.tsx";
import { Overview } from "./overview.tsx";
import { DEPOT_API, type Tab, tabOf } from "./part.ts";
import { Tags } from "./tags.tsx";
import { Twins } from "./twins.tsx";

const BinSheet = lazyPart(() => import("./bin-sheet"));
export default function Files() {
  // ?tab=tags 直接打開那一頁；?tag=12 直接打開那個標籤（前台標籤頁的「改這個標籤」）。
  const q = useLocalSearchParams<{ tab?: string; tag?: string }>();
  const [tab, setTab] = useState<Tab>(q.tag ? "tags" : tabOf(q.tab));
  const [bin, setBin] = useState(false);
  const { data: d, fail, loading, reload } = useApi<DepotAdmin>(DEPOT_API, { fresh: 0 });
  return (
    <AdminScreen code="files" onRefresh={() => refresh(DEPOT_API)}>
      <SegmentTabs
        perRow={4}
        value={tab}
        onChange={setTab}
        options={[
          { key: "all", label: "總覽" },
          { key: "tags", label: "標籤", count: d?.total.asks || undefined },
          { key: "twins", label: "重複", count: d?.twins.length || undefined },
          { key: "log", label: "紀錄" },
        ]}
      />
      {tab === "log" ? (
        <Changes />
      ) : loading ? (
        <SkeletonRows />
      ) : !d ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : tab === "tags" ? (
        <Tags d={d} first={Number(q.tag) || 0} />
      ) : tab === "twins" ? (
        <Twins list={d.twins} />
      ) : (
        <Overview d={d} to={setTab} bin={() => setBin(true)} />
      )}
      {bin ? <BinSheet onClose={() => setBin(false)} /> : null}
    </AdminScreen>
  );
}
