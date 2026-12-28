/** AI 中心：現在用哪一種 AI、今天用了多少、每一項工作用哪個模型。按了馬上生效，五秒內可以復原。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { Card, ErrorView, flashText, ListRow, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import type { AiView } from "@shared/ai.ts";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { Jobs } from "./jobs.tsx";
import { Mode } from "./mode.tsx";
import { AI_AT, type AiChange } from "./part.ts";
import { ClaudeUse, DayUse } from "./usage.tsx";

export default function AiCenter() {
  const { data: v, fail, loading, reload } = useApi<AiView>(AI_AT, { fresh: 0, poll: 60 });
  const [busy, setBusy] = useState(false);
  const change = async (x: AiChange): Promise<void> => {
    setBusy(true);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", AI_AT, { ver: v?.ver, change: x });
      await refresh(AI_AT);
      undoBar(undo, () => refresh(AI_AT));
    } catch (e) {
      flashText(errorText(e), "bad");
      void refresh(AI_AT);
    }
    setBusy(false);
  };
  const part = v && { v, change: (x: AiChange) => void change(x), busy };
  return (
    <AdminScreen code="ai" onRefresh={reload}>
      {part ? (
        <Cols
          left={
            <>
              <Mode {...part} />
              <DayUse v={part.v} />
              <ClaudeUse {...part} />
            </>
          }
          right={
            <>
              <Card gap={0}>
                <ListRow icon="ph-sparkle" title="問 AI" subtitle="會員問 AI 的全部設定：用哪一個、次數、聊天室、公告、問答庫" href="/admin/ask" />
              </Card>
              <Jobs {...part} />
            </>
          }
        />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
