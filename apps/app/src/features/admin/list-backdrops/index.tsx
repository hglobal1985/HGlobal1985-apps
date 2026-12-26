/** 清單封面底圖：會員做「文字封面」時可以挑的圖。可以一次上傳好幾張、改名字、排順序。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh, upload, useApi, withQuery } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, EditSheet, EmptyState, ErrorView, Field, flashText, FormBlock, Icon, pickImages, Press, ProgressBar, SkeletonRows, SortList, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import type { ListBackdrop } from "@shared/walk/list.ts";
import { ListCoverView } from "@/features/lists/cover.tsx";
import { AdminScreen } from "../screen.tsx";

const LIST = "/list-backdrops";
const EDIT = "/admin/list-backdrops";
const fresh = () => refresh(LIST);
const cover = (x: ListBackdrop) => ({ text: "清單名稱", color: "forest" as const, pic: x.pic });
export default function BackdropsPage() {
  const { sp, sz } = useTheme();
  const { large } = useLayout();
  const { data, fail, reload } = useApi<{ items: ListBackdrop[] }>(LIST, { fresh: 0 });
  const [up, setUp] = useState<{ n: number; all: number; part: number } | null>(null);
  const [open, setOpen] = useState<ListBackdrop | null>(null);
  const add = async () => {
    const pics = await pickImages({ many: true, max: 1600 });
    let last: UndoInfo | null = null;
    try {
      for (const [n, p] of pics.entries()) {
        setUp({ n, all: pics.length, part: 0 });
        const name = p.name.replace(/\.[^.]+$/, "").slice(0, 20);
        last = (await upload<{ undo: UndoInfo }>(withQuery(EDIT, { name }), p.file, { method: "POST", onProgress: (part) => setUp({ n, all: pics.length, part }) })).undo;
      }
      // 一次好幾張就不放復原：只收回最後一張會看不懂。
      if (last && pics.length === 1) undoBar(last, fresh);
      else if (last) flashText(`新增了 ${pics.length} 張底圖`);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setUp(null);
      pics.forEach((p) => p.forget());
      void fresh();
    }
  };
  const order = (items: ListBackdrop[]) => void mutate<{ items: ListBackdrop[] }>(LIST, () => ({ items }), () => api("PUT", EDIT, { ids: items.map((x) => x.id) })).catch((e) => flashText(errorText(e), "bad"));
  return (
    <AdminScreen code="list-backdrops" onRefresh={reload}>
      {data ? <Button fullWidth={!large} icon="image-outline" label="上傳底圖（可以一次選好幾張）" loading={!!up} onPress={() => void add()} /> : null}
      <Text tone="muted">橫式的照片最好看（大約 16：9）。清單名稱會自動放大、加深一層底色，字一定看得清楚。</Text>
      {up ? <ProgressBar value={(up.n + up.part) / up.all} label={`上傳第 ${up.n + 1} 張，一共 ${up.all} 張`} /> : null}
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows picture />
      ) : !data.items.length ? (
        <EmptyState icon="ph-image" title="還沒有底圖" body="會員現在只能選單色的封面。" />
      ) : (
        <FormBlock title="順序" hint="會員挑的時候照這個順序。按住左邊的點可以拖。">
          <SortList
            items={data.items}
            keyOf={(x) => x.id}
            label={(x) => x.name}
            onChange={order}
            render={(x) => (
              <Press squeeze="row" label={`改「${x.name}」`} onPress={() => setOpen(x)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(8) }}>
                <View style={{ width: sz(128) }}>
                  <ListCoverView cover={cover(x)} w={256} radius={10} />
                </View>
                <Text bold style={{ flex: 1 }}>
                  {x.name}
                </Text>
                <Icon name="create-outline" size={20} />
              </Press>
            )}
          />
        </FormBlock>
      )}
      {open ? <OneSheet key={open.id} x={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
function OneSheet({ x, onClose }: { x: ListBackdrop; onClose: () => void }) {
  const [name, setName] = useState(x.name);
  const save = async () => {
    await api("PUT", EDIT, { id: x.id, name });
    await fresh();
  };
  return (
    <EditSheet title="改底圖" dirty={name.trim() !== x.name} why={name.trim() ? undefined : "請填名字"} onSave={save} onClose={onClose}>
      <ListCoverView cover={cover(x)} w={600} radius={14} />
      <Field label="名字" value={name} onChange={setName} max={20} />
      <Drop id={x.id} />
    </EditSheet>
  );
}
function Drop({ id }: { id: string }) {
  const close = useSheetDismiss();
  const drop = () =>
    void api<{ undo: UndoInfo }>("DELETE", `${EDIT}/${id}`)
      .then((r) => (void fresh(), undoBar(r.undo, fresh)))
      .catch((e) => flashText(errorText(e), "bad"));
  return (
    <>
      <Button variant="danger" icon="trash-outline" label="刪除這張底圖" onPress={() => close(drop)} />
      <Text variant="callout" tone="muted">
        正在用這張的清單，會改用原本選的底色。
      </Text>
    </>
  );
}
