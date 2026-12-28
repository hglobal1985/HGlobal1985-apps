/** 主人按「編輯」以後：名稱、副標題點進去就能改（離開那一格自動存），換封面、成效、網址，內容可以拖順序。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { Cover } from "@kit/content";
import { leavePage, useUnsaved } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, EditSheet, EmptyState, Field, flashText, Menu, SortList, SwitchRow, Text, undoBar, type UndoInfo, UrlBox } from "@kit/ui";
import { count } from "@shared/text.ts";
import { LIST_NOTE_MAX, LIST_SUB_MAX, LIST_TITLE_MAX, type ListItem, type ListPage, listSlug, type MyLists } from "@shared/walk/list.ts";
import { TILE_LABEL } from "@shared/walk/tile.ts";
import { freshLists } from "./add.tsx";
import { CoverSheet } from "./cover-sheet.tsx";
import { ListCoverView } from "./cover.tsx";
import { StatsSheet } from "./stats-sheet.tsx";

export default function Edit({ page: { list, set, showCard, items }, url }: { page: ListPage; url: string }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState<"cover" | "stats" | "link" | null>(null);
  const [note, setNote] = useState<ListItem | null>(null);
  const put = async (part: object) => {
    const r = await api<{ undo: UndoInfo }>("PUT", url, part);
    await freshLists();
    undoBar(r.undo, freshLists);
  };
  const say = (e: unknown) => flashText(errorText(e), "bad");
  const sort = (next: ListItem[]) => void mutate<ListPage>(url, (d) => ({ ...d, items: next }), () => api("PUT", `${url}/items/order`, { ids: next.map((x) => x.id) })).catch(say);
  const drop = (x: ListItem) =>
    void mutate<ListPage, { undo: UndoInfo | null }>(url, (d) => ({ ...d, items: d.items.filter((y) => y.id !== x.id) }), () => api("PUT", `${url}/items`, { kind: x.kind, id: x.ref, put: false }))
      .then((r) => {
        void freshLists();
        if (r.undo) undoBar(r.undo, freshLists);
      })
      .catch(say);
  return (
    <View style={{ gap: sp(16) }}>
      <Card gap={12}>
        <Auto label="清單名稱" value={list.title} max={LIST_TITLE_MAX} need save={(title) => put({ title })} />
        <Auto label="副標題" value={list.sub} max={LIST_SUB_MAX} hint="寫一句這份清單是給誰的，可以不填" save={(sub) => put({ sub })} />
        <UrlBox line path={list.path} live say="填了安麗會員編號，才有分享的網址" />
        <SwitchRow label="最上面放我的名片" sub="朋友打開時會先看到你是誰" value={showCard} onChange={(v) => void put({ showCard: v }).catch(say)} />
      </Card>
      <View style={{ flexDirection: "row", gap: sp(14), alignItems: "center" }}>
        <View style={{ width: "46%", maxWidth: 260 }}>
          <ListCoverView cover={list.cover} w={260} radius={14} />
        </View>
        <View style={{ flex: 1, gap: sp(8) }}>
          <Button size="small" fullWidth variant="secondary" icon="image-outline" label="更換封面" onPress={() => setOpen("cover")} />
          <Button size="small" fullWidth variant="secondary" icon="stats-chart-outline" label={`成效 ${count(list.clicks)}`} onPress={() => setOpen("stats")} />
          <Button size="small" fullWidth variant="secondary" icon="link" label="網址與刪除" onPress={() => setOpen("link")} />
        </View>
      </View>
      {items.length ? (
        <SortList
          items={items}
          keyOf={(x) => x.id}
          label={(x) => x.tile?.title ?? "已下架的內容"}
          onChange={sort}
          render={(x) => (
            <Row
              item={x}
              menu={[
                { label: x.note ? "改備註" : "寫備註", icon: "chatbox-ellipses-outline" as const, onPress: () => setNote(x) },
                x.tile?.pic ? { label: "設為封面", icon: "image-outline" as const, why: set?.mode === "item" && set.item === x.id ? "現在就是封面" : undefined, onPress: () => void put({ cover: { ...set, mode: "item", item: x.id } }).catch(say) } : null,
                { label: "從清單拿掉", icon: "trash-outline" as const, danger: true, onPress: () => drop(x) },
              ]}
            />
          )}
        />
      ) : (
        <EmptyState compact icon="ph-bookmark-simple-bold" title="這份清單還是空的" body="在課程、教材、系列、中心或食譜按「收藏」，就能放進來。" />
      )}
      {open === "cover" && set ? <CoverSheet id={list.id} title={list.title} set={set} now={list.cover} onClose={() => setOpen(null)} /> : null}
      {open === "stats" ? <StatsSheet id={list.id} title={list.title} onClose={() => setOpen(null)} /> : null}
      {open === "link" ? <LinkSheet url={url} slug={list.slug} code={list.path?.split("/")[1] ?? null} id={list.id} put={put} onClose={() => setOpen(null)} /> : null}
      {note ? <NoteSheet item={note} url={url} onClose={() => setNote(null)} /> : null}
    </View>
  );
}
function Row({ item: x, menu }: { item: ListItem; menu: React.ComponentProps<typeof Menu>["items"] }) {
  const { sp, sz } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(68), paddingVertical: sp(6) }}>
      <View style={{ width: sz(84) }}>
        <Cover pic={x.tile?.pic ?? null} title={x.tile?.title ?? "已下架"} tint={x.tile?.tint ?? "sage"} w={sz(84)} radius={8} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="callout" bold lines={2} tone={x.tile ? undefined : "muted"}>
          {x.tile?.title ?? "已下架的內容"}
        </Text>
        {x.note ? (
          <Text variant="caption" tone="accent" lines={2}>
            {x.note}
          </Text>
        ) : (
          <Text variant="caption" tone="muted" lines={1}>
            {x.tile ? TILE_LABEL[x.kind] : "朋友看不到這一列"}
          </Text>
        )}
      </View>
      <Menu items={menu} label={`${x.tile?.title ?? "已下架的內容"}的更多動作`} />
    </View>
  );
}
/** 點進去就能改，離開那一格或按 Enter 自動存；改到一半要離開會先問。 */
function Auto({ label, value, max, hint, need, save }: { label: string; value: string; max: number; hint?: string; /** 不能是空的。 */ need?: boolean; save: (v: string) => Promise<void> }) {
  const [v, setV] = useState(value);
  const [busy, setBusy] = useState(false);
  const dirty = v.trim() !== value && !busy;
  const put = async (): Promise<boolean> => {
    const next = v.trim();
    if (next === value || busy) return true;
    if (need && !next) {
      setV(value);
      return true;
    }
    setBusy(true);
    try {
      await save(next);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsaved(dirty, { save: put, discard: () => setV(value), saveLabel: "儲存" });
  return <Field label={label} value={v} onChange={setV} max={max} hint={hint} onBlur={() => void put()} onEnter={() => void put()} />;
}
function LinkSheet({ url, slug, id, code, put, onClose }: { url: string; slug: string; id: string; /** 還沒填會員編號是 null。 */ code: string | null; put: (part: object) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState(slug);
  const mine = useApi<MyLists>("/lists", { fresh: 60 }).data?.items ?? [];
  const next = v.trim().toLowerCase();
  const was = slug.toLowerCase();
  const bad = next === was ? "" : !listSlug(next) ? "要 3～30 個英文、數字或連字號，頭尾不能是連字號" : mine.some((x) => x.id !== id && x.slug === next) ? "你的另一份清單已經用了這個名稱" : "";
  const remove = async () => {
    // 可以馬上復原，所以不用再問一次。
    try {
      const r = await api<{ undo: UndoInfo }>("DELETE", url);
      onClose();
      leavePage("/me/lists");
      void freshLists();
      undoBar(r.undo, freshLists);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <EditSheet title="網址與刪除" dirty={next !== was} why={bad ? "網址名稱還不能用" : undefined} onClose={onClose} onSave={() => put({ slug: next })}>
      <Field label="網址名稱" value={v} onChange={setV} max={30} paste={false} hint="3～30 個英文、數字或連字號；改了以後舊網址還是打得開" />
      <UrlBox path={code && `/${code}/${next}`} live={next === was} when="儲存" bad={bad || undefined} say={code ? undefined : "填了安麗會員編號，才有分享的網址"} />
      <Button variant="danger" icon="trash-outline" label="刪除這份清單" onPress={() => void remove()} />
    </EditSheet>
  );
}
function NoteSheet({ item, url, onClose }: { item: ListItem; url: string; onClose: () => void }) {
  const [v, setV] = useState(item.note);
  const save = async () => {
    await api("PUT", `${url}/items/${item.id}`, { note: v.trim() });
    await freshLists();
  };
  return (
    <EditSheet title="備註" subtitle={item.tile?.title} dirty={v.trim() !== item.note} onClose={onClose} onSave={save}>
      <Field label="想跟朋友說的話" value={v} onChange={setV} multiline rows={3} max={LIST_NOTE_MAX} autoFocus placeholder="例：先看這一堂，前十分鐘就懂了" />
    </EditSheet>
  );
}
