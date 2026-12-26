/** 按下去：畫面先拿掉那一件再送出，失敗就放回來。要先說一句話的（例如不通過的原因）先打開小面板。 */
import { useState, type ReactNode } from "react";
import { api, errorText, mutate, refresh } from "@kit/data";
import { BottomSheet, Button, Field, flashText, undoBar, useSheetDismiss, type UndoInfo } from "@kit/ui";
import type { TodayPage } from "@shared/admin.ts";
import type { TodoButton } from "@shared/talk.ts";
import { without, type Task } from "./model.ts";

export const TODAY = "/admin/today";
const again = () => refresh(TODAY, "/todos");
type What = Pick<Task, "key" | "title">;

async function send(from: string, t: What, b: TodoButton, extra?: Record<string, string>): Promise<void> {
  const r = await mutate<TodayPage, { undo?: UndoInfo } | undefined>(from, (d) => without(d, t.key), () => api(b.method ?? "POST", b.path, { ...b.body, ...extra }));
  if (r?.undo) undoBar(r.undo, again);
  else flashText(`已${b.label}`);
  void refresh("/todos");
}
/** from＝畫面上這一疊是哪一支查詢來的：管理中心的「今天」，或通知頁的「要你處理的事」（/todos）。 */
export function useAct(from = TODAY): { press: (t: What, b: TodoButton) => void; sheet: ReactNode } {
  const [ask, setAsk] = useState<{ t: What; b: TodoButton } | null>(null);
  const press = (t: What, b: TodoButton) => (b.ask ? setAsk({ t, b }) : void send(from, t, b).catch((e) => flashText(errorText(e), "bad")));
  return { press, sheet: ask ? <Ask from={from} {...ask} onClose={() => setAsk(null)} /> : null };
}
function Ask({ from, t, b, onClose }: { from: string; t: What; b: TodoButton; onClose: () => void }) {
  const [words, setWords] = useState("");
  return (
    <BottomSheet title={b.label} subtitle={t.title} onClose={onClose} footer={<Send from={from} t={t} b={b} words={words} />}>
      <Field label={b.ask!.hint} value={words} onChange={setWords} multiline rows={3} max={200} autoFocus />
    </BottomSheet>
  );
}
function Send({ from, t, b, words }: { from: string; t: What; b: TodoButton; words: string }) {
  const close = useSheetDismiss();
  const go = () => close(() => void send(from, t, b, { [b.ask!.field]: words.trim() }).catch((e) => flashText(errorText(e), "bad")));
  return <Button fullWidth label={b.label} onPress={go} />;
}
