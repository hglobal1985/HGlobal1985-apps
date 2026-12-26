/** 改中心的地址、地圖、停車場。同一個地址的中心，停車場會一起改。 */
import { useState } from "react";
import { api, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { EditSheet, Field, flashText, Select, SpecialRules, Text, undoBar, type UndoInfo } from "@kit/ui";
import { isHq } from "@shared/member.ts";
import { centerSpecials } from "@shared/special.ts";
import { type CenterPage, centerTitle, mapUrl, type ParkingList, parkingFrom } from "@shared/walk/center.ts";
import { badUrl, ParkingRows, type ParkRow, rowOf, spotsOf } from "./parking-rows.tsx";

export default function EditPlace({ d, url, onClose }: { d: CenterPage; url: string; onClose: () => void }) {
  const { sp } = useTheme();
  const { viewer } = useSession();
  const p = d.place!;
  /** 只有寰宇總部有「交通方式」這個分頁。 */
  const isHqUnit = d.tabs.some((t) => t.key === "way");
  const plain = d.name === centerTitle(d.unitName);
  const { data } = useApi<{ lists: ParkingList[] }>("/parking-lists");
  const [name, setName] = useState(plain ? "" : d.name);
  const [address, setAddress] = useState(p.address);
  const [map, setMap] = useState(p.mapUrl);
  const [list, setList] = useState(p.listId ?? "");
  const [rows, setRows] = useState<readonly ParkRow[]>(p.parking.map(rowOf));
  const [touched, setTouched] = useState(false);
  const change = (next: (old: readonly ParkRow[]) => ParkRow[]) => {
    setTouched(true);
    setRows(next);
  };
  const pickList = (id: string) => {
    setList(id);
    const from = data?.lists.find((l) => l.id === id);
    change((old) => (from ? parkingFrom(from.spots, spotsOf(old)).map(rowOf) : [...old]));
  };
  const bad = badUrl(rows) || (!!map.trim() && !mapUrl(map));
  const nameDirty = isHq(viewer) && name.trim() !== (plain ? "" : d.name);
  const save = async () => {
    const r = await api<{ undo: UndoInfo; also: string[] }>("PUT", `${url}/info`, {
      ...(nameDirty ? { shownName: name } : {}),
      ...(address !== p.address ? { address } : {}),
      ...(map !== p.mapUrl ? { mapUrl: map } : {}),
      ...(touched ? { parking: spotsOf(rows), listId: list || null } : {}),
    });
    void refresh(url, "/find", "/centers");
    undoBar(r.undo, () => refresh(url, "/find", "/centers"));
    if (r.also.length) flashText(`同地址的${r.also.join("、")}也一起改了`);
  };
  return (
    <EditSheet title="地址和停車" subtitle={d.name} tall dirty={nameDirty || address !== p.address || map !== p.mapUrl || touched} why={bad ? "地圖和停車場的網址要從 https 開始" : undefined} onSave={save} onClose={onClose}>
      <SpecialRules rules={centerSpecials(isHqUnit)} />
      {isHq(viewer) ? <Field label="畫面上顯示的名字" value={name} onChange={setName} max={30} placeholder={centerTitle(d.unitName)} hint="不填就用會員中心登記的名字" /> : null}
      <Field label="地址" value={address} onChange={setAddress} max={200} placeholder="某市某路 1 號 2 樓（有電梯）" hint="括號裡可以寫補充說明" />
      <Field label="地圖網址（可以不填）" value={map} onChange={setMap} kind="url" max={300} placeholder="貼上 Google 地圖的分享網址" hint="不填就用地址找" />
      <Text variant="headline">附近停車場</Text>
      {data?.lists.length ? <Select label="用共用的停車場清單" value={list} onChange={pickList} options={[{ key: "", label: "不用，自己填" }, ...data.lists.map((l) => ({ key: l.id, label: l.name, sub: `${l.spots.length} 個停車場` }))]} /> : null}
      <ParkingRows rows={rows} onChange={change} locked={!!list} walk />
      {list ? (
        <Text variant="callout" tone="muted" style={{ paddingBottom: sp(4) }}>
          名稱和網址照清單，這裡只要填走路幾分鐘。清單在後台「停車場清單」改。
        </Text>
      ) : null}
    </EditSheet>
  );
}
