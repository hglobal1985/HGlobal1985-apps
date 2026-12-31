/** 照片的順序：平常是最新的在前；拖過的那一個資料夾照拖的排，按一下可以恢復（杜杜龍 2026-12-31）。只有能管理這個中心的人有。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, fromPic, Img, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import { dayText } from "@shared/time.ts";
import type { Photo } from "@shared/walk/center.ts";

type Props = { list: readonly Photo[]; url: string; use: "cover" | "edm"; /** 哪一個資料夾；null＝最外面。 */ album: string | null; onClose: () => void };
export default function OrderPhotos({ list, url, use, album, onClose }: Props) {
  const { sp } = useTheme();
  const [now, setNow] = useState([...list]);
  /** 按了恢復：存的時候清掉自己排的。 */
  const [back, setBack] = useState(false);
  const hand = list.some((x) => x.hand);
  const fresh = () => refresh(url, "/albums");
  const save = async () => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", `${url}/photos/order`, { ids: back ? [] : now.map((x) => x.id), use, album });
    await fresh();
    undoBar(undo, fresh);
  };
  const newest = () => {
    setBack(true);
    setNow([...list].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || b.at.localeCompare(a.at)));
  };
  return (
    <EditSheet title="照片的順序" subtitle={hand && !back ? "現在照你排的；之後新傳的會放在最前面" : "平常是最新的在前；拖左邊的把手可以自己排"} tall dirty={(back && hand) || now.some((x, i) => x !== list[i])} onSave={save} onClose={onClose}>
      {hand ? <Button fullWidth variant="secondary" icon="refresh" label="恢復成最新的在前面" disabled={back} why={back ? "已經恢復了，按儲存就生效" : undefined} onPress={newest} /> : null}
      <SortList
        items={now}
        keyOf={(x) => x.id}
        label={(x) => `第 ${now.indexOf(x) + 1} 張照片`}
        onChange={(next) => (setNow(next), setBack(false))}
        render={(x, i) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
            <Img {...fromPic(x.pic)} w={96} ratio={16 / 9} radius={8} style={{ width: sp(112) }} />
            <Text style={{ flex: 1 }}>{`第 ${i + 1} 張${x.on ? `　${dayText(x.on)}` : ""}${x.video ? "　短片" : ""}`}</Text>
          </View>
        )}
      />
    </EditSheet>
  );
}
