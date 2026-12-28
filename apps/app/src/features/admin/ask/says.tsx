/** 問 AI › 聊天室 › 提示文字：回答下面那一句、建議問題上的標籤。 */
import { useState } from "react";
import { Button, Card, EditSheet, Field, FormBlock, ListRow, SwitchRow, Text } from "@kit/ui";
import { ASK_RULES, ASK_SAY_MAX, ASK_SAYS, type AskSays, HOUR_MARK, LEFT_MARK } from "@shared/ask-rules.ts";
import { AskScreen } from "./part.tsx";

const KEYS = Object.keys(ASK_SAYS) as (keyof AskSays)[];
export default function AskSaysPage() {
  const [edit, setEdit] = useState<{ key: keyof AskSays; text: string } | null>(null);
  return (
    <AskScreen title="提示文字">
      {(v, change, busy) => {
        const base = edit ? ASK_RULES.says[edit.key] : "";
        return (
          <>
            <FormBlock title="要不要顯示">
              <SwitchRow label="回答下面顯示剩餘次數" value={v.showLeft} disabled={busy} onChange={(showLeft) => void change({ showLeft })} />
              <SwitchRow label="預設問題標「免扣次數」" sub="已經有人問過、有存好答案的才標" value={v.showFree} disabled={busy} onChange={(showFree) => void change({ showFree })} />
            </FormBlock>
            <Card gap={0}>
              {KEYS.map((key, i) => (
                <ListRow key={key} line={i < KEYS.length - 1} title={ASK_SAYS[key]} subtitle={v.says[key]} titleLines={1} onPress={() => setEdit({ key, text: v.says[key] })} />
              ))}
            </Card>
            <Text variant="callout" tone="muted">
              {`${LEFT_MARK}會自動換成還剩幾次；不限次數的人會看到「今日提問不限次數。」`}
            </Text>
            {edit ? (
              <EditSheet title={ASK_SAYS[edit.key]} dirty={edit.text.trim() !== v.says[edit.key]} why={edit.text.trim() ? undefined : "請寫一句話，或按「恢復建議文字」"} onSave={() => change({ says: { ...v.says, [edit.key]: edit.text.trim() } })} onClose={() => setEdit(null)}>
                <Field label="會員看到這一句" multiline rows={3} max={ASK_SAY_MAX} value={edit.text} hint={edit.key === "failed" ? undefined : edit.key === "done" ? `${HOUR_MARK}會換成幾點恢復` : `想顯示還剩幾次，就寫${LEFT_MARK}`} onChange={(text) => setEdit({ ...edit, text })} />
                {edit.text !== base ? <Button variant="secondary" label="恢復建議文字" onPress={() => setEdit({ ...edit, text: base })} /> : null}
              </EditSheet>
            ) : null}
          </>
        );
      }}
    </AskScreen>
  );
}
