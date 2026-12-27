/** 按下去：畫面先拿掉那一件再送出，失敗就放回來。要先說一句話的（例如不通過的原因）先打開小面板。同一種很多件可以勾好一起按。 */
import { useState, type ReactNode } from "react";
import { api, errorText, mutate, refresh } from "@kit/data";
import { BottomSheet, Button, Field, flashText, undoBar, useSheetDismiss, type UndoInfo } from "@kit/ui";
import type { TodayPage as Whole } from "@shared/admin.ts";
import type { TodoButton } from "@shared/talk.ts";
import { callsOf, without, type Task } from "./model.ts";

export const TODAY = "/admin/today";
const again = () => refresh(TODAY, "/todos");
/** 「今天」有主動提醒，AI助理 那裡的沒有。 */
type Todos = Pick<Whole, "n" | "groups"> & { alerts?: Whole["alerts"] };
type What = Pick<Task, "key" | "title">;
/** 一件，或勾起來的很多件。 */
type Press = { t: What; b: TodoButton }[];

async function send(from: string, list: Press, extra?: Record<string, string>): Promise<void> {
  const b = list[0]!.b;
  const undo: UndoInfo[] = [];
  let why = "";
  let bad = 0;
  const calls = callsOf(list.map((x) => ({ key: x.t.key, b: x.b })), extra);
  // 先全部從畫面拿掉；沒成功的，最後跟伺服器對一次就會回來。
  await mutate<Todos, void>(from, (d) => list.reduce((a, x) => without(a, x.t.key), d), async () => {
    for (let i = 0; i < calls.length; i += 4)
      await Promise.all(
        calls.slice(i, i + 4).map(async (x) => {
          try {
            const r = await api<{ undo?: UndoInfo } | undefined>(x.method, x.path, x.body);
            if (r?.undo) undo.push(r.undo);
          } catch (e) {
            bad += x.keys.length;
            why = errorText(e);
          }
        }),
      );
    if (bad === list.length) throw new Error(why);
  });
  const n = list.length - bad;
  if (undo.length === 1 && !bad && list.length === 1) undoBar(undo[0]!, again);
  else if (undo.length)
    undoBar(`已${b.label} ${n} 件`, async () => {
      for (const u of undo) await api("POST", `/undo/${u.id}`);
      await again();
    });
  else flashText(list.length > 1 ? `已${b.label} ${n} 件` : `已${b.label}`);
  if (bad) {
    flashText(`有 ${bad} 件沒有成功：${why}`, "bad");
    await refresh(from);
  }
  void refresh("/todos");
}
/** from＝畫面上這一疊是哪一支查詢來的：管理中心的「今天」，或 AI助理(報名與審核) 的「要你處理的事」（/todos）。 */
export function useAct(from = TODAY): { press: (t: What, b: TodoButton) => void; pressAll: (list: Press) => void; sheet: ReactNode } {
  const [ask, setAsk] = useState<Press | null>(null);
  const pressAll = (list: Press) => (list[0]?.b.ask ? setAsk(list) : void send(from, list).catch((e) => flashText(errorText(e), "bad")));
  return { press: (t, b) => pressAll([{ t, b }]), pressAll, sheet: ask ? <Ask from={from} list={ask} onClose={() => setAsk(null)} /> : null };
}
function Ask({ from, list, onClose }: { from: string; list: Press; onClose: () => void }) {
  const [words, setWords] = useState("");
  const { t, b } = list[0]!;
  return (
    <BottomSheet title={b.label} subtitle={list.length > 1 ? `這 ${list.length} 件都會收到同一段話` : t.title} onClose={onClose} footer={<Send from={from} list={list} words={words} />}>
      <Field label={b.ask!.hint} value={words} onChange={setWords} multiline rows={3} max={200} autoFocus />
    </BottomSheet>
  );
}
function Send({ from, list, words }: { from: string; list: Press; words: string }) {
  const close = useSheetDismiss();
  const { b } = list[0]!;
  const go = () => close(() => void send(from, list, { [b.ask!.field]: words.trim() }).catch((e) => flashText(errorText(e), "bad")));
  return <Button fullWidth label={list.length > 1 ? `${b.label} ${list.length} 件` : b.label} onPress={go} />;
}
