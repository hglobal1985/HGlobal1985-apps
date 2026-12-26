/** 關聯詞：意思一樣的放同一組，打其中一個，整組一起找。改了馬上生效，五秒內可以復原。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { Button, EditSheet, ErrorLine, Field, FormBlock, Icon, ListRow, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { splitWords } from "./split.ts";

const PATH = "/admin/search-words";
type Got = { groups: string[][] };
const again = () => refresh(PATH, "/search");

/** 改一組、加一組、刪一組；at＝-1 是新的，words 不到兩個就是刪掉。 */
export async function saveGroup(at: number, words: string[]): Promise<void> {
  const { groups } = await api<Got>("GET", PATH);
  const next = at < 0 ? [words, ...groups] : groups.flatMap((g, i) => (i === at ? (words.length > 1 ? [words] : []) : [g]));
  const { undo } = await api<{ undo: UndoInfo }>("PUT", PATH, { groups: next });
  await again();
  undoBar(undo, again);
}
export function Groups() {
  const { data, fail, loading, reload } = useApi<Got>(PATH, { fresh: 0 });
  const [open, setOpen] = useState<number | null>(null);
  return (
    <FormBlock title="關聯詞" hint="意思一樣的放同一組，打其中一個，整組一起找。例：水機、益之源、淨水器。">
      {loading ? <SkeletonRows count={3} /> : !data ? <ErrorLine message={errorText(fail)} onRetry={() => void reload()} /> : data.groups.map((g, i) => <ListRow key={g.join()} line title={g.join("、")} titleLines={3} onPress={() => setOpen(i)} right={<Icon name="chevron-forward" size={18} />} />)}
      <Button fullWidth variant="secondary" icon="add" label="加一組" disabled={!data} onPress={() => setOpen(-1)} />
      {open === null || !data ? null : <EditGroup at={open} words={data.groups[open] ?? []} onClose={() => setOpen(null)} />}
    </FormBlock>
  );
}
export function EditGroup({ at, words, onClose }: { at: number; words: string[]; onClose: () => void }) {
  const [text, setText] = useState(words.join("、"));
  const list = splitWords(text);
  const drop = at >= 0 && !list.length;
  return (
    <EditSheet title={at < 0 ? "加一組關聯詞" : "改關聯詞"} subtitle="用頓號、逗號或換行隔開" saveLabel={drop ? "刪掉這一組" : "儲存"} dirty={list.join() !== words.join()} why={drop || list.length > 1 ? undefined : "至少要兩個詞"} onSave={() => saveGroup(at, list)} onClose={onClose}>
      <Field value={text} onChange={setText} multiline rows={4} autoFocus placeholder="水機、益之源、淨水器" />
      <Text variant="caption" tone="muted">
        {drop ? "全部清空再儲存，就是刪掉這一組。" : "打錯字、同音字會自己認，不用另外寫。"}
      </Text>
    </EditSheet>
  );
}
