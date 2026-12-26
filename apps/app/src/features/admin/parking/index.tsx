/** 停車場清單：附近好幾個中心共用同一批停車場，改一次大家一起變；走路幾分鐘由每個中心自己填。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EditSheet, EmptyState, ErrorView, Field, flashText, Icon, SkeletonRows, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { PARKING_MAX, type ParkingList } from "@shared/walk/center.ts";
import { badUrl, ParkingRows, type ParkRow, rowOf, spotsOf } from "@/features/centers/parking-rows.tsx";
import { AdminScreen } from "../screen.tsx";

const LISTS = "/parking-lists";
const EDIT = "/admin/parking-lists";
const fresh = () => refresh(LISTS, "/centers");
const NEW: ParkingList = { id: "", name: "", spots: [], used: [] };

export default function ParkingPage() {
  const { sp } = useTheme();
  const { large } = useLayout();
  const { data, fail, reload } = useApi<{ lists: ParkingList[] }>(LISTS, { fresh: 0 });
  const [open, setOpen] = useState<ParkingList | null>(null);
  return (
    <AdminScreen code="parking" onRefresh={reload}>
      {data ? <Button fullWidth={!large} icon="add" label="新增停車場清單" onPress={() => setOpen(NEW)} /> : null}
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />
      ) : !data.lists.length ? (
        <EmptyState icon="ph-car" title="還沒有停車場清單" body="先建一份，再到中心的「編輯 › 地址和停車」選它。" />
      ) : (
        <CardGrid min={320}>
          {data.lists.map((x) => (
            <Card key={x.id} label={`${x.name}，${x.spots.length} 個停車場`} onPress={() => setOpen(x)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
                <Text variant="headline" style={{ flex: 1 }}>
                  {x.name}
                </Text>
                <Icon name="create-outline" size={20} />
              </View>
              <Text tone={x.spots.length ? undefined : "muted"}>{x.spots.map((s) => s.name || "（沒有名稱）").join("、") || "還沒有停車場"}</Text>
              <Text variant="callout" tone="muted">
                {x.used.length ? `使用中：${x.used.join("、")}` : "還沒有中心在用"}
              </Text>
            </Card>
          ))}
        </CardGrid>
      )}
      {open ? <ListSheet key={open.id} was={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
function ListSheet({ was, onClose }: { was: ParkingList; onClose: () => void }) {
  const [name, setName] = useState(was.name);
  const [rows, setRows] = useState<readonly ParkRow[]>(() => (was.id ? was.spots.map(rowOf) : [{ name: "", url: "", min: "" }]));
  const [touched, setTouched] = useState(false);
  const save = async () => {
    const r = await api<{ undo: UndoInfo | null }>(was.id ? "PUT" : "POST", was.id ? `${EDIT}/${was.id}` : EDIT, { name, spots: spotsOf(rows) });
    await fresh();
    if (r.undo) undoBar(r.undo, fresh);
  };
  return (
    <EditSheet
      title={was.id ? "停車場清單" : "新增停車場清單"}
      subtitle={was.used.length ? `${was.used.join("、")}會一起改` : `最多 ${PARKING_MAX} 個停車場`}
      tall
      dirty={touched || name.trim() !== was.name}
      why={!name.trim() ? "請填清單的名字" : badUrl(rows) ? "地圖網址要從 https 開始" : undefined}
      onSave={save}
      onClose={onClose}
    >
      <Field label="清單的名字" value={name} onChange={setName} max={40} placeholder="例如：民權西路附近" />
      <ParkingRows
        rows={rows}
        onChange={(next) => {
          setTouched(true);
          setRows(next);
        }}
      />
      {was.id ? <Drop was={was} /> : null}
    </EditSheet>
  );
}
function Drop({ was }: { was: ParkingList }) {
  const close = useSheetDismiss();
  const drop = () =>
    void api<{ undo: UndoInfo }>("DELETE", `${EDIT}/${was.id}`)
      .then((r) => (void fresh(), undoBar(r.undo, fresh)))
      .catch((e) => flashText(errorText(e), "bad"));
  return (
    <>
      <Button variant="danger" icon="trash-outline" label="刪除這份清單" onPress={() => close(drop)} />
      <Text variant="callout" tone="muted">
        刪除以後，用這份清單的中心會留著現在的停車資訊，改成自己填。
      </Text>
    </>
  );
}
