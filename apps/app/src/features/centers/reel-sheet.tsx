/** 這個中心最上面的封面怎麼放（杜杜龍 2027-01-01）：沒有改的那幾項跟著後台「中心照片與相簿」全站的；按「跟全站一樣」全部清掉自己改的。 */
import { useState } from "react";
import { api, refresh } from "@kit/data";
import { Button, EditSheet, undoBar, type UndoInfo } from "@kit/ui";
import type { CenterPage, ReelShow } from "@shared/walk/center.ts";
import { ReelFields } from "./reel-fields.tsx";

export default function ReelSheet({ d, url, onClose }: { d: CenterPage; url: string; onClose: () => void }) {
  const { all, own: first } = d.reelSet!;
  const [own, setOwn] = useState<Partial<ReelShow>>(first);
  const keys = Object.keys(own) as (keyof ReelShow)[];
  const dirty = keys.length !== Object.keys(first).length || keys.some((k) => own[k] !== first[k]);
  const save = async () => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", `${url}/reel`, own);
    void refresh(url);
    undoBar(undo, () => refresh(url));
  };
  return (
    <EditSheet title="最上面的封面" subtitle={`只改「${d.name}」的；哪幾張不要放，長按照片按「誰看得到」裡的「中心封面不顯示」`} tall dirty={dirty} onSave={save} onClose={onClose}>
      <ReelFields value={{ ...all, ...own }} onChange={(x) => setOwn({ ...own, ...x })} />
      <Button fullWidth variant="secondary" icon="refresh" label="跟全站一樣" disabled={!keys.length} why={keys.length ? undefined : "現在就是跟全站一樣"} onPress={() => setOwn({})} />
    </EditSheet>
  );
}
