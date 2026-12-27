/** 詞庫整批貼上：一行一個，「正確寫法=錯字1、錯字2」。已經有的把錯字併進去，不會重複。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { BottomSheet, Button, Field, flashText, Select, SwitchRow, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import type { WordKind } from "@shared/speech.ts";
import { KIND_OPTIONS } from "./word-sheet.tsx";

export default function PasteSheet({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  return (
    <BottomSheet title="整批貼上" subtitle="一行一個：正確寫法=錯字1、錯字2" tall onClose={onClose}>
      <Body onDone={onDone} />
    </BottomSheet>
  );
}
function Body({ onDone }: { onDone: () => void }) {
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<WordKind>("other");
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = text.split("\n").filter((x) => x.trim()).length;
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ skipped: string[]; undo: UndoInfo }>("POST", "/admin/glossary/paste", { text, kind, hint });
      close();
      onDone();
      if (r.skipped.length) flashText(`只有一個字的沒有收：${r.skipped.slice(0, 5).join("、")}`, "plain");
      undoBar(r.undo, onDone);
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <>
      <Field paste value={text} onChange={setText} multiline rows={9} autoFocus placeholder={"紐崔萊=牛催來、紐翠萊\n益之源=益之園"} />
      <Select label="新的詞放在哪一類" value={kind} options={KIND_OPTIONS} onChange={setKind} />
      <SwitchRow label="轉文字以前先提醒 AI" value={hint} onChange={setHint} />
      <Text variant="callout" tone="muted">
        已經有的詞會把錯字加進去，原本的分類和備註不會動。
      </Text>
      <Button fullWidth loading={busy} disabled={!n} label={n > 1 ? `放進 ${n} 個詞` : "放進詞庫"} onPress={() => void send()} />
    </>
  );
}
