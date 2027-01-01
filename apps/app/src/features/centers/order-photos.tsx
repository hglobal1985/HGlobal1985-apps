/** 相簿和照片的順序：平常是最新的在前；照片拖過以後照拖的排，按一下可以恢復（杜杜龍 2026-12-31）。相簿排在照片前面，兩段各自排。只有能管理這個中心的人有。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, fromPic, Img, Section, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import { dayText } from "@shared/time.ts";
import type { Photo } from "@shared/walk/center.ts";
import type { Book } from "./posters.tsx";

type Props = { list: readonly Photo[]; books: readonly Book[]; url: string; use: "cover" | "edm"; /** 哪一本相簿；null＝最外面。 */ album: string | null; onClose: () => void };
export default function OrderPhotos({ list, books, url, use, album, onClose }: Props) {
  const { sp } = useTheme();
  const [now, setNow] = useState([...list]);
  const [shelf, setShelf] = useState([...books]);
  /** 按了恢復：存的時候清掉自己排的。 */
  const [back, setBack] = useState(false);
  const hand = list.some((x) => x.hand);
  const both = list.length > 1 && books.length > 1;
  const moved = (back && hand) || now.some((x, i) => x !== list[i]);
  const shelved = shelf.some((x, i) => x !== books[i]);
  const fresh = () => refresh(url, "/albums");
  const save = async () => {
    const put = (path: string, body: object) => api<{ undo: UndoInfo }>("PUT", `${url}${path}`, body);
    const first = shelved ? await put("/albums/order", { ids: shelf.map((x) => x.id) }) : null;
    const then = moved ? await put("/photos/order", { ids: back ? [] : now.map((x) => x.id), use, album }) : null;
    await fresh();
    const done = then ?? first;
    // 兩段都動過：按一次復原，兩段一起回去。
    if (done) undoBar(done.undo, async () => {
      if (first && then) await api("POST", `/undo/${first.undo.id}`);
      await fresh();
    });
  };
  const newest = () => {
    setBack(true);
    setNow([...list].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || b.at.localeCompare(a.at)));
  };
  const row = (pic: Pic | null, text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
      <Img {...fromPic(pic)} w={96} ratio={16 / 9} radius={8} style={{ width: sp(112) }} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
  const part = (title: string, body: ReactNode) => (both ? <Section title={title} look="plain">{body}</Section> : body);
  return (
    <EditSheet title={both ? "相簿和照片的順序" : books.length > 1 ? "相簿的順序" : "照片的順序"} subtitle={hand && !back ? "照片現在照你排的；之後新傳的會放在最前面" : "平常是最新的在前；拖左邊的把手可以自己排"} tall dirty={moved || shelved} onSave={save} onClose={onClose}>
      {books.length > 1
        ? part("相簿", <SortList items={shelf} keyOf={(x) => x.id} label={(x) => x.title} onChange={setShelf} render={(x) => row(x.list[0]?.pic ?? null, `${x.title}　${x.list.length} 張`)} />)
        : null}
      {hand ? <Button fullWidth variant="secondary" icon="refresh" label="照片恢復成最新的在前面" disabled={back} why={back ? "已經恢復了，按儲存就生效" : undefined} onPress={newest} /> : null}
      {list.length > 1
        ? part(
            "照片",
            <SortList
              items={now}
              keyOf={(x) => x.id}
              label={(x) => `第 ${now.indexOf(x) + 1} 張照片`}
              onChange={(next) => (setNow(next), setBack(false))}
              render={(x, i) => row(x.pic, `第 ${i + 1} 張${x.on ? `　${dayText(x.on)}` : ""}${x.video ? "　短片" : ""}`)}
            />,
          )
        : null}
    </EditSheet>
  );
}
