/** 社群平台：會員在基本資料可以加哪幾種連結。拖了換順序，點一個可以改名、換圖示、停用。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, upload, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, ErrorView, Field, flashText, Img, ListRow, Pill, pickImages, SkeletonRows, SortList, SwitchRow, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { act, freshId, idGet } from "../data.ts";

type Platform = { key: string; name: string; icon: string; /** 自己傳的圖示。 */ own: boolean; custom: boolean; active: boolean; links: number };
const PATH = idGet("platforms/list", {});
export function Platforms() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<{ list: Platform[] }>(PATH);
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <SkeletonRows count={8} />;
  if (!data) return <ErrorView fail={fail!} onRetry={reload} />;
  const order = async (list: Platform[]) => {
    put(PATH, { ...data, list });
    if (!(await act("platforms/order", { keys: list.map((p) => p.key) }, "順序換好了"))) await reload();
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Button fullWidth variant="secondary" icon="add" label="加一個平台" onPress={() => setOpen("")} />
      <SortList
        items={data.list} keyOf={(p) => p.key} label={(p) => p.name} onChange={(list) => void order(list)}
        render={(p) => <ListRow dense title={p.name} subtitle={p.links ? `${p.links} 個連結` : undefined} leading={<Icon src={p.icon} />} right={p.active ? undefined : <Pill tone="muted" label="停用" />} onPress={() => setOpen(p.key)} />}
      />
      {open !== null ? <PlatformSheet key={open} p={data.list.find((x) => x.key === open) ?? null} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function Icon({ src, size = 32 }: { src: string; size?: number }) {
  const { sz } = useTheme();
  return <Img src={src} fit="contain" clear style={{ width: sz(size), height: sz(size), borderRadius: 8 }} />;
}
function PlatformSheet({ p, onClose }: { p: Platform | null; onClose: () => void }) {
  const { sp } = useTheme();
  const [name, setName] = useState(p?.name ?? "");
  const [active, setActive] = useState(p?.active ?? true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const r = await api<Saved>("POST", "/id/platforms/save", { ...(p ? { key: p.key } : {}), name: name.trim(), active });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText(p ? "改好了" : "加好了，記得再放一張圖示");
    freshId();
  };
  const icon = async (file: Blob | null) => {
    setBusy(true);
    try {
      const r = await upload<Saved>(`/id/platforms/icon?key=${encodeURIComponent(p!.key)}`, file ?? new Blob([]));
      if (r.undo) undoBar(r.undo, freshId);
      else flashText("換好了");
      freshId();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const pick = async () => {
    const [f] = await pickImages({ max: 256 });
    if (f) await icon(f.file);
  };
  const drop = async () => {
    if (await act("platforms/drop", { key: p!.key }, "刪掉了")) onClose();
  };
  return (
    <EditSheet title={p ? p.name : "加一個平台"} dirty={name.trim() !== (p?.name ?? "") || active !== (p?.active ?? true)} why={name.trim() ? undefined : "還沒取名稱"} onSave={save} onClose={onClose}>
      <Field label="名稱" value={name} onChange={setName} max={30} autoFocus={!p} />
      {p ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
            <Icon src={p.icon} size={52} />
            <View style={{ flex: 1 }}>
              <Button fullWidth variant="secondary" icon="image-outline" label="換圖示" loading={busy} onPress={() => void pick()} />
            </View>
            {p.own ? <Button variant="ghost" label="用原本的" disabled={busy} onPress={() => void icon(null)} /> : null}
          </View>
          <SwitchRow label="會員可以加這種連結" sub="停用以後，已經加的都還在，只是不能再新加" value={active} onChange={setActive} disabled={p.custom} why={p.custom ? "「自己取名字的連結」不能停用" : undefined} />
          {p.custom ? null : <Button variant="danger" icon="trash-outline" label="刪掉這個平台" why={p.links ? `還有 ${p.links} 個連結在用，請先停用` : undefined} onPress={() => void drop()} />}
        </>
      ) : null}
    </EditSheet>
  );
}
