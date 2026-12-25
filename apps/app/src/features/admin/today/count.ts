/** 房間選單上「今天」的紅色數字：管理中心開著的時候，不管在哪一頁都跟著更新。 */
import { useEffect } from "react";
import { useApi } from "@kit/data";
import type { TodayPage } from "@shared/admin.ts";
import { roomCounts } from "../slots.ts";
import { leftOf } from "./model.ts";

export function useTodayCount(): void {
  const { data } = useApi<TodayPage>("/admin/today", { poll: 60, fresh: 60 });
  const n = data ? leftOf(data) : null;
  useEffect(() => {
    if (n !== null) roomCounts.set((c) => ({ ...c, today: n }));
  }, [n]);
}
