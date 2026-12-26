/** 個別指定某一位的容量：先選人，再填多大、為什麼。存了馬上生效，五秒內可以復原。 */
import { useState } from "react";
import { api, errorText, refresh } from "@kit/data";
import { Button, EditSheet, Field, flashText, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { PersonRow } from "@shared/admin.ts";
import { gbText } from "@shared/locker.ts";
import { PersonLine, PersonPick } from "../parts/person-pick.tsx";
import { SizePick } from "./size-pick.tsx";

export type Given = { person: PersonRow; /** 個別指定的；null＝現在照獎銜。 */ gb: number | null; note: string; /** 他現在有多大（說給人看的）。 */ now?: string; /** 還沒個別指定時，從多大開始改。 */ start?: number };
export default function QuotaSheet({ was, onClose }: { was: Given | null; onClose: () => void }) {
  const [who, setWho] = useState<PersonRow | null>(was?.person ?? null);
  const first = was?.gb ?? was?.start ?? 10;
  const [gb, setGb] = useState<number | null>(first);
  const [note, setNote] = useState(was?.note ?? "");
  const given = was?.gb != null;
  const send = async (value: number | null) => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", "/admin/locker/quota", { member: who!.id, gb: value, note: value === null ? "" : note });
    void refresh("/admin/locker");
    undoBar(undo, () => refresh("/admin/locker"));
  };
  const drop = async () => {
    try {
      await send(null);
      onClose();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <EditSheet title={given ? "改他的容量" : "指定某一位的容量"} tall always={!given} dirty={gb !== first || note !== (was?.note ?? "") || (!was && !!who)} saveLabel="儲存" why={!who ? "先選一位" : gb === null ? "還沒填多大" : undefined} onSave={() => send(gb)} onClose={onClose}>
      {who ? <PersonLine p={who} onChange={was ? undefined : () => setWho(null)} /> : <PersonPick onPick={setWho} autoFocus />}
      {who ? (
        <>
          {was?.now ? <Text variant="callout" tone="muted">{`他現在：${was.now}`}</Text> : null}
          <SizePick gb={gb} onChange={setGb} />
          <Field label="為什麼（只有後台看得到）" value={note} onChange={setNote} max={100} placeholder="例如：負責拍活動的影片" />
          {gb !== null ? (
            <Text variant="callout" tone="muted">
              {`存了以後，不管他的獎銜是什麼，都是 ${gbText(gb)}。`}
            </Text>
          ) : null}
          {given ? <Button fullWidth variant="danger" label="不指定了，照獎銜就好" onPress={() => void drop()} /> : null}
        </>
      ) : null}
    </EditSheet>
  );
}
