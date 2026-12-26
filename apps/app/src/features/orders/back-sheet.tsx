/** 退回、移除資格：寫一句原因（他會看到）。常用的點一下就填好。 */
import { useState } from "react";
import { api, refresh } from "@kit/data";
import { Chips, EditSheet, Field, undoBar, type UndoInfo } from "@kit/ui";
import { BACK_QUICK } from "@shared/walk/order.ts";
import { TOUCHED } from "./say.ts";

export function BackSheet({ ids, names, out, onClose, onDone }: { ids: string[]; names: string; /** 移除已經通過的資格（只有一筆）。 */ out?: boolean; onClose: () => void; onDone: () => void }) {
  const [why, setWhy] = useState("");
  const text = why.trim();
  return (
    <EditSheet
      title={out ? "移除上課資格" : ids.length > 1 ? `退回 ${ids.length} 筆報名` : "退回報名"}
      subtitle={names}
      saveLabel={out ? "移除" : "退回"}
      dirty={!!text}
      always={out}
      why={out || text ? undefined : "先寫原因，他會看到"}
      onClose={onClose}
      onSave={async () => {
        const { undo } = await api<{ undo: UndoInfo }>("POST", out ? `/orders/${ids[0]}/out` : "/orders/review", out ? { why: text } : { ids, ok: false, why: text });
        onDone();
        undoBar(undo, () => refresh(...TOUCHED));
      }}
    >
      {out ? null : <Chips scroll={false} label="常用的原因" options={BACK_QUICK.map((k) => ({ key: k, label: k }))} value={text} onChange={setWhy} />}
      <Field label={out ? "原因（可以不寫）" : "原因"} value={why} onChange={setWhy} multiline max={200} placeholder="例：獎銜不符合" hint="他會在通知和報名紀錄裡看到" />
    </EditSheet>
  );
}
