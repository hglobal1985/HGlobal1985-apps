/** 設定：帳單從每月幾號開始、換一把用量金鑰。 */
import { useState } from "react";
import { api, errorText, refresh } from "@kit/data";
import { Button, Card, Fold, flashText, lazyPart, Select, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CostPage } from "@shared/cost.ts";
import { COST } from "./part.ts";

const DAYS = Array.from({ length: 31 }, (_, i) => ({ key: String(i + 1), label: `每月 ${i + 1} 日` }));
const KeySheet = lazyPart(() => import("./key-sheet"));
export function Setup({ p }: { p: CostPage }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(p.cycle.day);
  const save = async (n: number) => {
    const was = day;
    setDay(n);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", `${COST}/day`, { day: n });
      void refresh(COST);
      undoBar(undo, () => (setDay(p.cycle.day), refresh(COST)));
    } catch (e) {
      setDay(was);
      flashText(errorText(e), "bad");
    }
  };
  if (p.problem === "off") return null;
  return (
    <Fold title="設定" icon="ph-gear-six-fill" defaultOpen={p.problem === "none" || p.problem === "key"}>
      <Card bare gap={16}>
        {p.problem === "none" ? null : <Select label="帳單從每月幾號開始" value={String(day)} options={DAYS} onChange={(n) => void save(Number(n))} hint="照 Cloudflare 帳單上的日期；每個月從這一天重新算免費額度。" />}
        <Text variant="callout" tone="muted">
          {p.mail ? `用得太快、快超過、自動暫停時，寄信到 ${p.mail}。` : "還沒有設定要寄信給誰。"}
        </Text>
        <Button fullWidth variant="secondary" icon="key-outline" label={p.problem === "none" ? "貼上用量金鑰" : "換一把用量金鑰"} onPress={() => setOpen(true)} />
      </Card>
      {open ? <KeySheet p={p} onClose={() => setOpen(false)} /> : null}
    </Fold>
  );
}
