/** 改中心的地址、地圖、停車場。同一個地址的中心，停車場會一起改。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EditSheet, Field, flashText, IconButton, Select, Text, undoBar, type UndoInfo } from "@kit/ui";
import { isHq } from "@shared/member.ts";
import { type CenterPage, centerTitle, mapUrl, type Parking, PARKING_MAX, type ParkingList, parkingFrom } from "@shared/walk/center.ts";

type Row = { name: string; url: string; min: string };
const rowOf = (x: Parking): Row => ({ name: x.name, url: x.url, min: x.min ? String(x.min) : "" });
export default function EditPlace({ d, url, onClose }: { d: CenterPage; url: string; onClose: () => void }) {
  const { sp } = useTheme();
  const { viewer } = useSession();
  const p = d.place!;
  const plain = d.name === centerTitle(d.unitName);
  const { data } = useApi<{ lists: ParkingList[] }>("/parking-lists");
  const [name, setName] = useState(plain ? "" : d.name);
  const [address, setAddress] = useState(p.address);
  const [map, setMap] = useState(p.mapUrl);
  const [list, setList] = useState(p.listId ?? "");
  const [rows, setRows] = useState<Row[]>(p.parking.map(rowOf));
  const [touched, setTouched] = useState(false);
  const change = (next: Row[]) => {
    setTouched(true);
    setRows(next);
  };
  const set = (i: number, part: Partial<Row>) => change(rows.map((r, n) => (n === i ? { ...r, ...part } : r)));
  const move = (i: number, by: number) => {
    const next = [...rows];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x!);
    change(next);
  };
  const clean = (): Parking[] => rows.map((r) => ({ name: r.name.trim(), url: r.url.trim(), min: Number(r.min) || null }));
  const pickList = (id: string) => {
    setList(id);
    const from = data?.lists.find((l) => l.id === id);
    change(from ? parkingFrom(from.spots, clean()).map(rowOf) : rows);
  };
  const bad = rows.some((r) => r.url.trim() && !mapUrl(r.url)) || (!!map.trim() && !mapUrl(map));
  const nameDirty = isHq(viewer) && name.trim() !== (plain ? "" : d.name);
  const save = async () => {
    const r = await api<{ undo: UndoInfo; also: string[] }>("PUT", `${url}/info`, {
      ...(nameDirty ? { shownName: name } : {}),
      ...(address !== p.address ? { address } : {}),
      ...(map !== p.mapUrl ? { mapUrl: map } : {}),
      ...(touched ? { parking: clean(), listId: list || null } : {}),
    });
    void refresh(url, "/find", "/centers");
    undoBar(r.undo, () => refresh(url, "/find", "/centers"));
    if (r.also.length) flashText(`同地址的${r.also.join("、")}也一起改了`);
  };
  return (
    <EditSheet title="地址和停車" subtitle={d.name} tall dirty={nameDirty || address !== p.address || map !== p.mapUrl || touched} why={bad ? "地圖和停車場的網址要從 https 開始" : undefined} onSave={save} onClose={onClose}>
      {isHq(viewer) ? <Field label="畫面上顯示的名字" value={name} onChange={setName} max={30} placeholder={centerTitle(d.unitName)} hint="不填就用會員中心登記的名字" /> : null}
      <Field label="地址" value={address} onChange={setAddress} max={200} placeholder="某市某路 1 號 2 樓（有電梯）" hint="括號裡可以寫補充說明" />
      <Field label="地圖網址（可以不填）" value={map} onChange={setMap} kind="url" max={300} placeholder="貼上 Google 地圖的分享網址" hint="不填就用地址找" />
      <Text variant="headline">附近停車場</Text>
      {data?.lists.length ? <Select label="用共用的停車場清單" value={list} onChange={pickList} options={[{ key: "", label: "不用，自己填" }, ...data.lists.map((l) => ({ key: l.id, label: l.name, sub: `${l.spots.length} 個停車場` }))]} /> : null}
      {rows.map((r, i) => (
        <Card key={i} gap={8}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text bold style={{ flex: 1 }}>
              第 {i + 1} 個
            </Text>
            {list ? null : (
              <>
                <IconButton icon="arrow-up" label="往上移" onPress={() => (i ? move(i, -1) : undefined)} />
                <IconButton icon="arrow-down" label="往下移" onPress={() => (i < rows.length - 1 ? move(i, 1) : undefined)} />
                <IconButton icon="trash-outline" label={`刪除${r.name || "這一個"}`} danger onPress={() => change(rows.filter((_, n) => n !== i))} />
              </>
            )}
          </View>
          {list ? (
            <Text>{r.name}</Text>
          ) : (
            <>
              <Field label="名稱或提醒" value={r.name} onChange={(v) => set(i, { name: v })} max={60} placeholder="某某停車場，或「大樓沒有停車位」" />
              <Field label="地圖網址（可以不填）" value={r.url} onChange={(v) => set(i, { url: v })} kind="url" max={300} placeholder="貼上 Google 地圖的分享網址" />
            </>
          )}
          <Field label="走到中心幾分鐘（可以不填）" value={r.min} onChange={(v) => set(i, { min: v.replace(/\D/g, "").slice(0, 2) })} kind="number" max={2} />
        </Card>
      ))}
      {!list && rows.length < PARKING_MAX ? (
        <Button variant="secondary" icon="add" label="加一個停車場" onPress={() => change([...rows, { name: "", url: "", min: "" }])} />
      ) : null}
      {list ? (
        <Text variant="callout" tone="muted" style={{ paddingBottom: sp(4) }}>
          名稱和網址照清單，這裡只要填走路幾分鐘。清單在後台「停車場清單」改。
        </Text>
      ) : null}
    </EditSheet>
  );
}
