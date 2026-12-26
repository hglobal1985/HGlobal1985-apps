/** 改一下再採用：會員改得差不多了，自己再修幾個字。 */
import { useState } from "react";
import { EditSheet, Field, Text } from "@kit/ui";
import { SPEECH_FIX_MAX, type SpeechFixRow } from "@shared/speech.ts";
import { decide } from "./part.ts";

export default function ChangeSheet({ r, onClose }: { r: SpeechFixRow; onClose: () => void }) {
  const [v, setV] = useState(r.after);
  return (
    <EditSheet title="改一下再採用" always dirty={v.trim() !== r.after} saveLabel="採用" onSave={() => decide(r.id, { ok: true, after: v })} onClose={onClose}>
      <Text variant="callout" tone="muted">{`原本：${r.before}`}</Text>
      <Field label="採用的樣子" value={v} onChange={setV} multiline rows={6} max={SPEECH_FIX_MAX} autoFocus hint="整段清空就是拿掉這一段。" />
    </EditSheet>
  );
}
