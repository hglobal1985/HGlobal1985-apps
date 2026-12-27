/** 會多花錢的功能：預設全部關著，要用才自己打開；按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { Card, ErrorView, flashText, Section, SkeletonRows, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { amountText, type CostItem } from "@shared/cost.ts";
import { SPEND_KEYS, SPENDS, type SpendKey, type SpendRules } from "@shared/spend.ts";
import { COST } from "./part.ts";

const AT = "/admin/settings/spend";
/** 免費的用了多少：和「每一種服務」同一個數字。 */
const ITEM: Partial<Record<SpendKey, string>> = { box: "boxMemory", browser: "browser", mail: "email" };
function usedText(i: CostItem | undefined): string {
  if (!i || i.unknown || !i.included) return "";
  return i.used >= i.included ? "這一期免費的已經用完。" : `這一期免費的用了 ${amountText(i.used)}／${amountText(i.included)} ${i.unit}。`;
}

export function Spend({ items }: { items: readonly CostItem[] }) {
  const { data, fail, reload } = useApi<{ value: SpendRules; ver: number }>(AT);
  const [now, setNow] = useState<Partial<SpendRules>>({});
  const flip = async (k: SpendKey, on: boolean) => {
    setNow((v) => ({ ...v, [k]: on }));
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", AT, { change: { [k]: on }, text: `${on ? "打開" : "關掉"}「${SPENDS[k].label}」` });
      await refresh(AT);
      undoBar(undo, () => refresh(AT, COST));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setNow({});
  };
  return (
    <Section title="會多花錢的功能" icon="ph-coins-fill" look="plain">
      <Card gap={16}>
        <Text variant="callout" tone="muted">
          全部關著就不會再多花。要用的時候再打開，馬上生效，用完記得關。
        </Text>
        {data ? (
          SPEND_KEYS.map((k) => {
            const on = now[k] ?? data.value[k];
            const used = usedText(items.find((i) => i.id === ITEM[k]));
            return <SwitchRow key={k} label={SPENDS[k].label} sub={`${on ? SPENDS[k].on : SPENDS[k].off}${used}`} value={on} onChange={(v) => void flip(k, v)} />;
          })
        ) : fail ? (
          <ErrorView compact fail={fail} onRetry={reload} />
        ) : (
          <SkeletonRows count={4} />
        )}
      </Card>
    </Section>
  );
}
