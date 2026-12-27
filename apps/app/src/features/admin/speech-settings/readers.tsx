/** 誰看得到逐字稿：超級管理員指定來幫忙改稿的人（杜杜龍 2026-12-28）。加進來、拿掉都是按了就生效，可以復原。 */
import { useState } from "react";
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { Avatar, BottomSheet, Button, EmptyState, ErrorView, Field, flashText, FormBlock, ListRow, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { SpeechReader } from "@shared/speech.ts";

const PATH = "/admin/speech-readers";
const fresh = () => refresh(PATH, "/speech/", "/courses/", "/locker/files/");
async function set(who: SpeechReader, on: boolean): Promise<void> {
  try {
    const { undo } = await api<{ undo: UndoInfo }>(on ? "PUT" : "DELETE", `${PATH}/${encodeURIComponent(who.id)}`);
    undoBar(undo, fresh);
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  void fresh();
}
export function Readers() {
  const { data, fail, reload } = useApi<{ items: SpeechReader[] }>(PATH, { fresh: 0 });
  const [add, setAdd] = useState(false);
  return (
    <FormBlock title="誰看得到逐字稿">
      <Text tone="muted">逐字稿只有你看得到。加進來幫忙改稿的人，每一頁都看得到「逐字稿」；他改的字會送到「改錯字審核」等你通過。Line雲端頻道的檔案，上傳的人看得到自己的。</Text>
      {!data ? (
        fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={2} />
      ) : data.items.length ? (
        data.items.map((p) => <ListRow key={p.id} title={p.name} subtitle={p.sub} leading={<Avatar name={p.name} src={p.avatar} />} right={<Button size="small" variant="ghost" label="拿掉" onPress={() => void set(p, false)} />} />)
      ) : (
        <EmptyState compact icon="people-outline" title="還沒有加別人" />
      )}
      <Button fullWidth variant="secondary" icon="add" label="加一位幫忙改稿的人" onPress={() => setAdd(true)} />
      {add ? <Add has={data?.items ?? []} onClose={() => setAdd(false)} /> : null}
    </FormBlock>
  );
}
function Add({ has, onClose }: { has: readonly SpeechReader[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const word = q.trim();
  const { data } = useApi<{ items: SpeechReader[] }>([...word].length > 1 ? withQuery(`${PATH}/find`, { q: word }) : null, { keep: true });
  return (
    <BottomSheet tall title="加一位幫忙改稿的人" onClose={onClose}>
      <Field kind="search" label="找人" value={q} onChange={setQ} placeholder="打名字，兩個字以上" />
      {(data?.items ?? []).map((p) => {
        const already = has.some((x) => x.id === p.id);
        return (
          <ListRow
            key={p.id}
            title={p.name}
            subtitle={already ? "已經看得到了" : p.sub}
            leading={<Avatar name={p.name} src={p.avatar} />}
            onPress={
              already
                ? undefined
                : () => {
                    onClose();
                    void set(p, true);
                  }
            }
          />
        );
      })}
      {data && word.length > 1 && !data.items.length ? <Text tone="muted">找不到「{word}」。</Text> : null}
    </BottomSheet>
  );
}
