/** 這個中心最上面的封面怎麼放（杜杜龍 2027-01-01）：沒有改的那幾項跟著後台「中心照片與相簿」全站的；按「跟全站一樣」全部清掉自己改的。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { api, refresh } from "@kit/data";
import { Button, CardGrid, EditSheet, fromPic, Icon, Img, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CenterPage, ReelShow } from "@shared/walk/center.ts";
import { put } from "./album.tsx";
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
      <Musts d={d} url={url} />
      <ReelFields value={{ ...all, ...own }} onChange={(x) => setOwn({ ...own, ...x })} />
      <Button fullWidth variant="secondary" icon="refresh" label="跟全站一樣" disabled={!keys.length} why={keys.length ? undefined : "現在就是跟全站一樣"} onPress={() => setOwn({})} />
    </EditSheet>
  );
}
/** 指定必播的那幾張：按一張就取消，可以復原。要加的到相簿、EDM 長按照片。 */
function Musts({ d, url }: { d: CenterPage; url: string }) {
  const { c, sp } = useTheme();
  const list = [...new Map([...d.photos, ...d.posters].filter((p) => p.must).map((p) => [p.id, p])).values()];
  return (
    <View style={{ gap: sp(6) }}>
      <Text bold>{`指定必播 ${list.length} 張（最多 ${d.reelSet!.most} 張）`}</Text>
      <Text variant="callout" tone="muted">
        {list.length ? "一打開就先播這幾張，每一輪都會播到。按一張就取消。" : "在相簿或 EDM 長按照片，按「必播」，封面一定會播到。"}
      </Text>
      {list.length ? (
        <CardGrid min={76} gap={sp(6)}>
          {list.map((p, i) => (
            <Press key={p.id} squeeze="row" label={`取消第 ${i + 1} 張必播`} onPress={() => void put(url, "PUT", "/photos/many", { ids: [p.id], must: false })} style={{ borderRadius: 10, overflow: "hidden" }}>
              <Img {...fromPic(p.pic)} w={90} ratio={1} />
              <View style={{ position: "absolute", top: 3, right: 3, borderRadius: 99, backgroundColor: c.surface }}>
                <Icon name="close-circle" size={24} color={c.danger} />
              </View>
            </Press>
          ))}
        </CardGrid>
      ) : null}
    </View>
  );
}
