/** 社群連結：加、改、拿掉、排順序，每一步馬上生效、可以復原。清單上的順序就是個人頁上圖示的順序。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, cropImage, EditSheet, ErrorView, Field, flashText, Img, ListRow, pickImages, Press, SkeletonRows, SortList, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { LinkView, Saved } from "@shared/id-api.ts";

const LINKS = "/id/me/links";
type Platform = { key: string; name: string; icon: string; custom: boolean };
type Data = { links: LinkView[]; platforms: Platform[]; max: number };
type Edit = { platform: Platform; link: LinkView | null };
/** 小圖示的邊長（圖檔要在 64 KB 以內）。 */
const ICON = 128;

/** 個人頁、基本資料頁都看得到這一份：存好就換成新的。 */
async function keep(data: Data, r: Saved & { links: LinkView[] }, say: string): Promise<void> {
  put(LINKS, { ...data, links: r.links });
  if (r.undo) undoBar(r.undo, () => refresh(LINKS));
  else flashText(say);
}
const sent = (l: LinkView) => ({ id: l.id, url: l.url, label: l.label ?? undefined });
const save = async (data: Data, links: object[], say: string) => keep(data, await api<Saved & { links: LinkView[] }>("POST", "/id/me/links/save", { links }), say);

export function LinksSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="社群連結" subtitle="放在你的個人頁，大家按圖示就能找到你" onClose={onClose} tall>
      <List />
    </BottomSheet>
  );
}
function List() {
  const { data, fail, reload } = useApi<Data>(LINKS);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [moved, setMoved] = useState<LinkView[] | null>(null);
  if (!data) return fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={4} />;
  const list = moved ?? data.links;
  const sort = async (next: LinkView[]) => {
    setMoved(next);
    try {
      await save(data, next.map(sent), "順序換好了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setMoved(null);
  };
  const platformOf = (l: LinkView): Platform => data.platforms.find((p) => p.key === l.platform) ?? { key: l.platform, name: l.name, icon: l.icon, custom: l.custom };
  return (
    <>
      {list.length ? (
        <SortList
          items={list}
          keyOf={(l) => l.id}
          label={(l) => l.name}
          onChange={(next) => void sort(next)}
          render={(l) => <ListRow title={l.name} subtitle={l.url.replace(/^https?:\/\/(www\.)?/, "")} leading={<Pic src={l.icon} />} onPress={() => setEdit({ platform: platformOf(l), link: l })} />}
        />
      ) : null}
      <Platforms list={data.platforms} full={list.length >= data.max ? `最多放 ${data.max} 個` : undefined} onPick={(platform) => setEdit({ platform, link: null })} />
      {edit ? <OneSheet data={data} {...edit} onClose={() => setEdit(null)} /> : null}
    </>
  );
}
function Pic({ src, size = 40 }: { src: string; size?: number }) {
  const { sz } = useTheme();
  return (
    <View style={{ width: sz(size), height: sz(size) }}>
      <Img src={src} w={size} fill fit="contain" radius={10} clear />
    </View>
  );
}
function Platforms({ list, full, onPick }: { list: Platform[]; full?: string; onPick: (p: Platform) => void }) {
  const { c, sz, sp } = useTheme();
  if (full)
    return (
      <Text variant="callout" tone="muted">
        {full}，要加新的請先拿掉一個。
      </Text>
    );
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" bold>
        加一個
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {list.map((p) => (
          <Press key={p.key} label={`加上 ${p.name}`} onPress={() => onPick(p)} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), paddingLeft: sp(8), paddingRight: sp(14), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
            <Pic src={p.icon} size={28} />
            <Text variant="callout">{p.name}</Text>
          </Press>
        ))}
      </View>
    </View>
  );
}

function OneSheet({ data, platform, link, onClose }: Edit & { data: Data; onClose: () => void }) {
  const [url, setUrl] = useState(link?.url ?? "");
  const [label, setLabel] = useState(link?.label ?? "");
  const mine = { ...(link ? { id: link.id } : { platform: platform.key }), url: url.trim(), label: label.trim() || undefined };
  const store = () => save(data, link ? data.links.map((l) => (l.id === link.id ? mine : sent(l))) : [...data.links.map(sent), mine], link ? "存好了" : "加好了");
  return (
    <EditSheet title={platform.name} dirty={url !== (link?.url ?? "") || label !== (link?.label ?? "")} why={url.trim() ? undefined : "請貼上網址"} saveLabel={link ? undefined : "加上去"} onSave={store} onClose={onClose}>
      <Field label="網址" kind="url" value={url} onChange={setUrl} max={300} placeholder="從那個 App 複製連結，貼在這裡" autoFocus={!link} />
      <Field label={platform.custom ? "名稱" : "顯示的名稱（選填）"} value={label} onChange={setLabel} max={30} placeholder={platform.custom ? "例如：我的部落格" : platform.name} />
      {link ? <More data={data} link={link} platform={platform} /> : null}
    </EditSheet>
  );
}
function More({ data, link, platform }: { data: Data; link: LinkView; platform: Platform }) {
  const close = useSheetDismiss();
  const [busy, setBusy] = useState(false);
  const run = async (how: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await how();
      close();
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  const icon = async () => {
    const [x] = await pickImages();
    if (!x) return;
    await run(async () => {
      const small = await cropImage(x.uri, null, { ratio: 1, max: ICON, quality: 0.8 });
      await keep(data, await api("POST", `/id/me/links/icon?id=${link.id}`, small.file), "圖示換好了");
    });
  };
  return (
    <>
      {platform.custom ? <Button variant="secondary" icon="image-outline" label="換一張小圖示" loading={busy} onPress={() => void icon()} /> : null}
      <Button variant="danger" icon="trash-outline" label="拿掉這個連結" loading={busy} onPress={() => void run(() => save(data, data.links.filter((l) => l.id !== link.id).map(sent), "拿掉了"))} />
    </>
  );
}
