/** 後台「問 AI」各分頁共用：讀設定、改一項馬上生效（五秒內可以復原）、分頁的底。 */
import { useState, type ReactNode } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { ErrorView, flashText, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import type { AskRules } from "@shared/ask-rules.ts";
import { AdminScreen } from "../screen.tsx";

export const ASK_AT = "/admin/settings/ask";
export const HOME_AT = "/admin/ask/home";
/** 存好了回 true（面板用來決定要不要關）。 */
export type Change = (x: Partial<AskRules>) => Promise<boolean>;
export function useRules() {
  const { data, fail, loading, reload } = useApi<{ value: AskRules; ver: unknown }>(ASK_AT, { fresh: 0 });
  const [busy, setBusy] = useState(false);
  const change: Change = async (x) => {
    if (busy) return false;
    setBusy(true);
    try {
      const { undo } = await api<{ undo?: UndoInfo | null }>("PUT", ASK_AT, { ver: data?.ver, change: x });
      await refresh(ASK_AT);
      if (undo) undoBar(undo, () => refresh(ASK_AT));
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      void refresh(ASK_AT);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { v: data?.value, fail, loading, reload, change, busy };
}
/** 分頁：標題、返回「問 AI」；設定讀好了才畫。 */
export function AskScreen({ title, sub, home, right, onRefresh, children }: { title: string; sub?: string; home?: boolean; right?: ReactNode; onRefresh?: () => unknown; children: (v: AskRules, change: Change, busy: boolean) => ReactNode }) {
  const { v, fail, loading, reload, change, busy } = useRules();
  return (
    <AdminScreen code="ask" title={title} sub={sub} up={home ? undefined : "/admin/ask"} right={right} onRefresh={() => Promise.all([reload(), onRefresh?.()])}>
      {v ? children(v, change, busy) : loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}
    </AdminScreen>
  );
}
