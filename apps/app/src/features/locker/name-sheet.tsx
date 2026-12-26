/** 改名字、改資料夾的網址名稱、新增資料夾：一個欄位的小面板。 */
import { useState } from "react";
import { EditSheet, Field } from "@kit/ui";

type Props = {
  title: string;
  label: string;
  first?: string;
  hint?: string;
  max?: number;
  saveLabel?: string;
  /** 可以存空白（網址名稱清掉＝用資料夾的名字）。 */
  blank?: boolean;
  onSave: (text: string) => Promise<unknown> | unknown;
  onClose: () => void;
};
export function NameSheet({ title, label, first = "", hint, max = 120, saveLabel, blank, onSave, onClose }: Props) {
  const [text, setText] = useState(first);
  const now = text.trim();
  return (
    <EditSheet title={title} dirty={now !== first} why={now || blank ? undefined : `先填${label}`} saveLabel={saveLabel} onClose={onClose} onSave={async () => (await onSave(now)) !== false}>
      <Field label={label} value={text} onChange={setText} hint={hint} max={max} autoFocus clearable />
    </EditSheet>
  );
}
