/** 新增或改一個詞。 */
import { useState } from "react";
import { api, errorText, refresh } from "@kit/data";
import { Button, EditSheet, Field, flashText, Select, SwitchRow, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { SPEECH_WORD, type SpeechWord, type SpeechWordSaved, WORD_KIND, type WordKind } from "@shared/speech.ts";
import type { GlossaryPath } from "./glossary.tsx";

export const KIND_OPTIONS = (Object.keys(WORD_KIND) as WordKind[]).map((key) => ({ key, label: WORD_KIND[key] }));
export default function WordSheet({ path, word, onClose }: { path: GlossaryPath; word: SpeechWord | null; onClose: () => void }) {
  const was = { term: word?.term ?? "", kind: word?.kind ?? ("other" as WordKind), wrongs: word?.wrongs.join("、") ?? "", hint: word?.hint ?? true, note: word?.note ?? "" };
  const [v, setV] = useState(was);
  const set = (x: Partial<typeof was>) => setV((old) => ({ ...old, ...x }));
  const dirty = JSON.stringify(v) !== JSON.stringify(was);
  const save = async () => {
    const r = await api<SpeechWordSaved>(word ? "PUT" : "POST", word ? `${path}/${word.id}` : path, v);
    void refresh(path);
    if (r.undo) undoBar(r.undo, () => refresh(path));
  };
  return (
    <EditSheet title={word ? "改這個詞" : "新增一個詞"} dirty={dirty} why={dirty && [...v.term.trim()].length < 2 ? "正確寫法至少要兩個字" : undefined} saveLabel={word ? "儲存" : "加入"} onSave={save} onClose={onClose}>
      <Field label="正確寫法" value={v.term} onChange={(term) => set({ term })} max={SPEECH_WORD.term} placeholder="紐崔萊" autoFocus={!word} />
      <Field label="常聽錯成什麼" value={v.wrongs} onChange={(wrongs) => set({ wrongs })} multiline rows={2} placeholder="牛催來、紐翠萊" hint="用「、」隔開。至少兩個字，太短會把別的句子也改掉。" />
      <Select label="分類" value={v.kind} options={KIND_OPTIONS} onChange={(kind) => set({ kind })} />
      <SwitchRow label="轉文字以前先提醒 AI" sub="常出現、常聽錯的才開；開太多反而沒效果" value={v.hint} onChange={(hint) => set({ hint })} />
      <Field label="備註（自己看的）" value={v.note} onChange={(note) => set({ note })} max={SPEECH_WORD.note} />
      {word ? <Drop path={path} word={word} /> : null}
    </EditSheet>
  );
}
function Drop({ path, word }: { path: GlossaryPath; word: SpeechWord }) {
  const close = useSheetDismiss();
  const drop = async () => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("DELETE", `${path}/${word.id}`);
      close();
      void refresh(path);
      undoBar(undo, () => refresh(path));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return <Button fullWidth variant="danger" icon="trash-outline" label="刪除這個詞" onPress={() => void drop()} />;
}
