/** 小編：長期幫一個中心新增、編輯課程的人。總部看得到每個中心；會長、總編輯、音控只管自己的中心。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, flashText, lazyPart, PersonRow, Pill, Select, SkeletonRows, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { EditorRow, EditorsPage } from "@shared/studio-api.ts";
import { AdminScreen } from "../screen.tsx";
import { EDITORS, RIGHTS } from "./part.ts";

const AddSheet = lazyPart(() => import("./add-sheet"));
const fresh = () => refresh(EDITORS);
export default function EditorsAdmin() {
  const { data, fail, reload } = useApi<EditorsPage>(EDITORS, { fresh: 0 });
  const [unit, setUnit] = useStay("unit", "");
  const [add, setAdd] = useState(false);
  const units = data?.units ?? [];
  const list = (data?.items ?? []).filter((x) => !unit || x.unit === unit);
  return (
    <AdminScreen code="editors" sub={data ? `一共 ${list.length} 位` : undefined} onRefresh={reload}>
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />
      ) : (
        <>
          <Text tone="muted">小編可以長期幫這個中心新增、編輯課程，也可以傳中心的照片和活動海報；看不到報名名單。只想請人幫某一堂課的忙，到那一堂的編輯頁按「這一堂的幫手」。</Text>
          <Button fullWidth icon="add" label="新增小編" onPress={() => setAdd(true)} />
          {units.length > 1 ? <Select label="中心" value={unit || null} placeholder="全部中心" options={units.map((u) => ({ key: u.id, label: u.name }))} onChange={setUnit} onClear={() => setUnit("")} /> : null}
          {list.length ? (
            <CardGrid min={320} max={3} gap={12}>
              {list.map((x) => (
                <One key={`${x.unit}:${x.member}`} x={x} />
              ))}
            </CardGrid>
          ) : (
            <EmptyState compact icon="ph-pencil-simple" title="還沒有小編" body="加進來以後，他會收到通知，後台就看得到「編輯課程」。" />
          )}
        </>
      )}
      {add && data ? <AddSheet units={units} unit={unit} has={data.items} onClose={() => setAdd(false)} /> : null}
    </AdminScreen>
  );
}
function One({ x }: { x: EditorRow }) {
  const { sp } = useTheme();
  const path = `${EDITORS}/${encodeURIComponent(x.member)}`;
  const same = (y: EditorRow) => y.member === x.member && y.unit === x.unit;
  const act = async (edit: (d: EditorsPage) => EditorsPage, send: () => Promise<{ undo: UndoInfo }>) => {
    try {
      const { undo } = await mutate<EditorsPage, { undo: UndoInfo }>(EDITORS, edit, send);
      undoBar(undo, fresh);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    void fresh();
  };
  const flip = (key: (typeof RIGHTS)[number]["key"]) => (on: boolean) => {
    const next = { ...x, [key]: on };
    const { create, editOthers, deleteOthers } = next;
    void act((d) => ({ ...d, items: d.items.map((y) => (same(y) ? next : y)) }), () => api("PUT", path, { unit: x.unit, create, editOthers, deleteOthers }));
  };
  const drop = () => void act((d) => ({ ...d, items: d.items.filter((y) => !same(y)) }), () => api("DELETE", `${path}?unit=${encodeURIComponent(x.unit)}`));
  return (
    <Card>
      <PersonRow person={{ id: x.member, name: x.name, avatar: x.avatar }} sub={[x.rank, x.center].filter(Boolean).join("・")} />
      {x.moved ? (
        <View style={{ gap: sp(4), alignItems: "flex-start" }}>
          <Pill label="已經換中心，權限停用" tone="warning" />
          <Text variant="caption" tone="muted">
            他現在不屬於{x.center}，不能改這裡的課。要繼續請他幫忙，到他的新中心加一次。
          </Text>
        </View>
      ) : (
        RIGHTS.map((r) => <SwitchRow key={r.key} label={r.label} sub={r.sub} value={x[r.key]} onChange={flip(r.key)} />)
      )}
      <Button size="small" variant="ghost" icon="trash-outline" label="不再當小編" onPress={drop} />
    </Card>
  );
}
