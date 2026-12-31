/**
 * 中心的「相簿」和「EDM」分頁，同一個（杜杜龍 2026-12-31：比照 LINE 雲頻道，兩邊同一套）：上面一本一本的資料夾，下面是還沒放進去的；點一本進去看。
 * 長按照片選好幾張，下面那一排：誰看得到、搬移、新資料夾、排序、剪下、分享、改名、刪除、下載、收藏，放不下的自動收進「更多」。長按一本有它自己的選單。
 * 縮圖左上角的記號（誰看得到）、整理的那幾顆，只有可以改這個中心的人看得到。＋傳的會放進現在打開的這一本。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useLayer } from "@kit/layers";
import { tileColumns, useRoom, useTheme } from "@kit/theme";
import { createStore } from "@kit/store";
import { BottomSheet, Button, CardGrid, flashFail, flashText, type HoldItem, IconButton, lazyPart, Press, shareIcon, SheetRow, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { PHOTO_SCOPE_TEXT, PHOTO_SCOPES, type PhotoScope } from "@shared/gate.ts";
import type { AlbumShot } from "@shared/walk/album.ts";
import { CENTER_ALBUM_NAME, type CenterAlbum as Album, type CenterPage, type Photo, type Poster } from "@shared/walk/center.ts";
import { Mosaic } from "../albums/parts.tsx";
import { NameSheet } from "../locker/name-sheet.tsx";
import { ScopeMark, scopeIcon } from "../share/scope-mark.tsx";
import { ShareSheet } from "../share/share-button.tsx";
import { courseOf, dropMany, PhotoWall } from "./posters.tsx";

const OrderPhotos = lazyPart(() => import("./order-photos"));

/** 打開的是哪一本，寫在網址上才分享得出去。 */
export const albumHref = (d: Pick<CenterPage, "path">, a: Album): string => `${d.path}?tab=${a.use ?? "album"}&book=${encodeURIComponent(a.id)}`;
/** 剪下來、等著貼到別本的照片。 */
const cut = createStore<{ url: string; ids: string[] } | null>(null);

/** 改一件事，存好就重讀、可以復原。 */
async function put(url: string, method: "POST" | "PUT" | "DELETE", path: string, body?: object): Promise<boolean> {
  const fresh = () => refresh(url, "/albums");
  try {
    const { undo } = await api<{ undo: UndoInfo }>(method, `${url}${path}`, body);
    await fresh();
    undoBar(undo, fresh);
    return true;
  } catch (e) {
    flashFail(e);
    return false;
  }
}
const many = (url: string, ids: readonly string[], to: { album?: string; scope?: PhotoScope; title?: string }): Promise<boolean> => put(url, "PUT", "/photos/many", { ids, ...to });

type What = "level" | "move" | "name" | "new" | "sort";
type Props = { d: CenterPage; url: string; /** cover＝相簿、edm＝活動海報。 */ use: "cover" | "edm"; /** 打開的那一本；null＝最外面。 */ book: string | null; onBook: (id: string | null) => void };
export function CenterAlbum({ d, url, use, book, onBook }: Props) {
  const { sp } = useTheme();
  const cols = tileColumns(useRoom("wide"));
  const edm = use === "edm";
  const all: readonly (Photo | Poster)[] = edm ? d.posters : d.photos;
  const albums = (d.albums ?? []).filter((a) => (a.use ?? "cover") === use);
  const now = albums.find((a) => a.id === book) ?? null;
  const [menu, setMenu] = useState<Album | null>(null);
  const [act, setAct] = useState<{ what: What; ids: string[]; done: () => void } | null>(null);
  const held = cut.use();
  useLayer(!!now, () => onBook(null), { inside: true });
  const inside = (id: string | null) => all.filter((p) => (id === null ? !p.album || !albums.some((a) => a.id === p.album) : p.album === id));
  const list = inside(now?.id ?? null);
  /** 排得動的：課程的海報跟著課程的日期。 */
  const mine = list.filter((p) => !courseOf(p));
  const byId = new Map(all.map((p) => [p.id, p]));

  const acts = (base: Record<"save" | "share" | "list", HoldItem>, chosen: readonly AlbumShot[], done: () => void): HoldItem[] => {
    const ids = chosen.map((x) => x.id);
    const none = base.save.why ?? (chosen.some((x) => byId.has(x.id) && courseOf(byId.get(x.id)!)) ? "選到課程的海報了，那幾張要到課程裡換" : undefined);
    const open = (what: What) => () => setAct({ what, ids, done });
    const drop: HoldItem = { key: "drop", label: "刪除", icon: "trash-outline", danger: true, why: none ?? (!d.edit && ids.some((id) => !d.mine?.includes(id)) ? "只能刪自己傳的" : undefined), act: () => (dropMany(url, ids), done()) };
    if (!d.edit) return d.add ? [base.save, base.share, base.list, drop] : [base.save, base.share, base.list];
    return [
      { key: "level", label: "誰看得到", icon: "eye-outline", why: none, act: open("level") },
      { key: "move", label: "搬移", icon: "folder-open-outline", why: none, act: open("move") },
      // 沒有先選照片也可以開一個空的。
      { key: "new", label: "新資料夾", icon: "ph-folder-plus", why: ids.length ? none : undefined, act: open("new") },
      { key: "sort", label: "排序", icon: "swap-vertical", why: mine.length > 1 ? undefined : "這裡只有一張，不用排", act: open("sort") },
      { key: "cut", label: "剪下", icon: "cut-outline", why: none, act: () => (cut.set({ url, ids }), done(), flashText(`已剪下 ${ids.length} 張，打開要放的資料夾再按「貼到這裡」`)) },
      base.share,
      { key: "name", label: "改名", icon: "create-outline", why: none ?? (ids.length > 1 ? "一次只能改一張照片的名稱" : undefined), act: open("name") },
      drop,
      base.save,
      base.list,
    ];
  };
  const head = now ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
      <IconButton icon="chevron-back" label="回到最外面" onPress={() => onBook(null)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="headline" role="heading" aria-level={2} lines={2}>
          {now.title}
        </Text>
        <Text variant="caption" tone="muted">
          {[`${list.length} 張`, d.edit ? PHOTO_SCOPE_TEXT[now.scope].title : ""].filter(Boolean).join("・")}
        </Text>
      </View>
      <IconButton icon="ellipsis-vertical" label={`「${now.title}」的更多動作`} onPress={() => setMenu(now)} />
    </View>
  ) : albums.length ? (
    <CardGrid cols={cols}>
      {albums.map((a) => (
        <Card key={a.id} a={a} ratio={edm ? 3 / 4 : 1} list={inside(a.id)} edit={d.edit} onPress={() => onBook(a.id)} onLongPress={() => setMenu(a)} />
      ))}
    </CardGrid>
  ) : null;
  const paste = held?.url === url && d.edit ? <Paste ids={held.ids} here={held.ids.every((id) => (byId.get(id)?.album ?? null) === (now?.id ?? null))} onPaste={() => void many(url, held.ids, { album: now?.id ?? "" }).then((ok) => ok && cut.set(null))} /> : null;
  const first = act && byId.get(act.ids[0]!);
  return (
    <>
      <PhotoWall
        list={list}
        pool={all}
        d={d}
        url={url}
        group={use}
        head={head || paste ? (
          <View style={{ gap: sp(12) }}>
            {head}
            {paste}
          </View>
        ) : undefined}
        empty={now ? "這個資料夾還是空的" : albums.length ? "都放進資料夾了" : edm ? "還沒有活動海報" : "還沒有照片"}
        menu={d.edit ? [{ label: "新資料夾", icon: "ph-folder-plus", onPress: () => setAct({ what: "new", ids: [], done: () => undefined }) }, ...(now ? [{ label: "這個資料夾的設定", icon: "settings-outline" as const, onPress: () => setMenu(now) }] : [])] : []}
        acts={acts}
      />
      {menu ? <AlbumMenu a={menu} n={inside(menu.id).length} d={d} url={url} onGone={() => onBook(null)} onClose={() => setMenu(null)} /> : null}
      {act?.what === "level" ? <ScopeSheet title={`這 ${act.ids.length} 張照片誰看得到？`} now={sameScope(act.ids.map((id) => byId.get(id)))} onPick={(scope) => void many(url, act.ids, { scope }).then((ok) => ok && act.done())} onClose={() => setAct(null)} /> : null}
      {act?.what === "new" ? <NewAlbum url={url} use={use} ids={act.ids} onMade={(a) => (act.done(), act.ids.length || onBook(a.id))} onClose={() => setAct(null)} /> : null}
      {act?.what === "sort" ? <OrderPhotos list={mine} url={url} use={use} album={now?.id ?? null} onClose={() => (act.done(), setAct(null))} /> : null}
      {act?.what === "move" ? <MoveSheet use={use} albums={albums} at={now?.id ?? null} n={act.ids.length} url={url} onPick={(album) => void many(url, act.ids, { album }).then((ok) => ok && act.done())} onClose={() => setAct(null)} /> : null}
      {act?.what === "name" && first ? <NameSheet blank title="照片的名稱" label="名稱" first={first.title ?? ""} max={60} hint="空白＝用中心的名稱" onSave={(title) => many(url, act.ids, { title }).then((ok) => (ok && act.done(), ok))} onClose={() => setAct(null)} /> : null}
    </>
  );
}
/** 選的這幾張設的都一樣才亮那一格。 */
const sameScope = (list: readonly (Photo | undefined)[]): PhotoScope | null => {
  const all = new Set(list.map((p) => p?.scope ?? "all"));
  return all.size === 1 ? [...all][0]! : null;
};
function Card({ a, ratio, list, edit, onPress, onLongPress }: { a: Album; ratio: number; list: readonly Photo[]; edit: boolean; onPress: () => void; onLongPress: () => void }) {
  const { c, sp, look } = useTheme();
  return (
    <Press squeeze="row" label={`打開「${a.title}」，${list.length} 張`} onPress={onPress} onLongPress={onLongPress} delayLongPress={420} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <View>
        <Mosaic pics={list.map((p) => p.pic)} ratio={ratio} />
        {edit ? (
          <View style={{ position: "absolute", top: 5, left: 5 }}>
            <ScopeMark scope={a.scope} size={22} />
          </View>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: sp(10), paddingVertical: sp(8), gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(6) }}>
          <Text bold lines={2} style={{ flex: 1 }}>
            {a.title}
          </Text>
          <Text variant="caption" tone="muted">
            {String(list.length)}
          </Text>
        </View>
      </View>
    </Press>
  );
}
function Paste({ ids, here, onPaste }: { ids: readonly string[]; here: boolean; onPaste: () => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button variant="cancel" label="取消" onPress={() => cut.set(null)} />
      <View style={{ flex: 1 }}>
        <Button fullWidth icon="clipboard-outline" label={`把 ${ids.length} 張貼到這裡`} disabled={here} why={here ? "這些照片本來就在這裡，先打開要放的資料夾" : undefined} onPress={onPaste} />
      </View>
    </View>
  );
}
/** 新資料夾：長按後的工具列、搬移的面板都用這一個；ids＝選好的這幾張直接放進去。 */
function NewAlbum({ url, use, ids, onMade, onClose }: { url: string; use: "cover" | "edm"; ids?: readonly string[]; onMade?: (a: Album) => void; onClose: () => void }) {
  const save = async (title: string) => {
    try {
      const { album, undo } = await api<{ album: Album; undo: UndoInfo }>("POST", `${url}/albums`, { title, use, ...(ids?.length ? { ids } : {}) });
      await refresh(url, "/albums");
      if (ids?.length) undoBar(undo, () => refresh(url, "/albums"));
      onMade?.(album);
      return true;
    } catch (e) {
      flashFail(e);
      return false;
    }
  };
  return <NameSheet title={ids?.length ? `把 ${ids.length} 張放進新資料夾` : "新資料夾"} label="資料夾名稱" max={CENTER_ALBUM_NAME} onSave={save} onClose={onClose} />;
}
function ScopeSheet({ title, sub, now, onPick, onClose }: { title: string; sub?: string; now: PhotoScope | null; onPick: (s: PhotoScope) => void; onClose: () => void }) {
  return (
    <BottomSheet title={title} subtitle={sub} onClose={onClose}>
      <Scopes now={now} onPick={onPick} />
    </BottomSheet>
  );
}
function Scopes({ now, onPick }: { now: PhotoScope | null; onPick: (s: PhotoScope) => void }) {
  const close = useSheetDismiss();
  return PHOTO_SCOPES.map((k) => <SheetRow key={k} icon={scopeIcon(k)} title={PHOTO_SCOPE_TEXT[k].title} subtitle={PHOTO_SCOPE_TEXT[k].sub} selected={now === k} onPress={() => close(() => onPick(k))} />);
}
type MoveProps = { use: "cover" | "edm"; albums: readonly Album[]; at: string | null; n: number; url: string; onPick: (album: string) => void; onClose: () => void };
function MoveSheet(p: MoveProps) {
  return (
    <BottomSheet title={`把 ${p.n} 張照片搬到`} onClose={p.onClose}>
      <Places {...p} />
    </BottomSheet>
  );
}
function Places({ use, albums, at, url, onPick }: MoveProps) {
  const close = useSheetDismiss();
  const [naming, setNaming] = useState(false);
  const pick = (id: string) => close(() => id !== (at ?? "") && onPick(id));
  return (
    <>
      <SheetRow icon="home-outline" title="最外面（不放資料夾）" selected={at === null} onPress={() => pick("")} />
      {albums.map((a) => (
        <SheetRow key={a.id} icon="folder-outline" title={a.title} subtitle={PHOTO_SCOPE_TEXT[a.scope].title} selected={at === a.id} onPress={() => pick(a.id)} />
      ))}
      <SheetRow icon="ph-folder-plus" title="新資料夾" onPress={() => setNaming(true)} />
      {naming ? <NewAlbum url={url} use={use} onMade={(a) => pick(a.id)} onClose={() => setNaming(false)} /> : null}
    </>
  );
}
type MenuWhat = "menu" | "name" | "level" | "share";
function AlbumMenu({ a, n, d, url, onGone, onClose }: { a: Album; n: number; d: CenterPage; url: string; onGone: () => void; onClose: () => void }) {
  const [what, setWhat] = useState<MenuWhat>("menu");
  const path = `/albums/${a.id}`;
  if (what === "name") return <NameSheet title="重新命名" label="資料夾名稱" first={a.title} max={CENTER_ALBUM_NAME} onSave={(title) => put(url, "PUT", path, { title })} onClose={onClose} />;
  if (what === "level") return <ScopeSheet title="誰看得到" sub={`「${a.title}」裡的照片一起改，之後放進來的也一樣`} now={a.scope} onPick={(scope) => void put(url, "PUT", path, { scope })} onClose={onClose} />;
  if (what === "share") return <ShareSheet title={`${d.name}・${a.title}`} url={albumHref(d, a)} onClose={onClose} />;
  const ids = (d.albums ?? []).filter((x) => x.use === a.use).map((x) => x.id);
  const at = ids.indexOf(a.id);
  const move = (by: 1 | -1) => {
    const next = ids.filter((x) => x !== a.id);
    next.splice(at + by, 0, a.id);
    void api("PUT", `${url}/albums/order`, { ids: next }).then(() => refresh(url), flashFail);
  };
  return (
    <BottomSheet title={a.title} subtitle={`${n} 張`} onClose={onClose}>
      <Rows edit={d.edit} first={at <= 0} last={at === ids.length - 1} next={setWhat} onMove={move} onDrop={() => void put(url, "DELETE", path).then((ok) => ok && onGone())} />
    </BottomSheet>
  );
}
function Rows({ edit, first, last, next, onMove, onDrop }: { edit: boolean; first: boolean; last: boolean; next: (w: MenuWhat) => void; onMove: (by: 1 | -1) => void; onDrop: () => void }) {
  const close = useSheetDismiss();
  return (
    <>
      <SheetRow icon={shareIcon()} title="分享" onPress={() => next("share")} />
      {edit ? (
        <>
          <SheetRow icon="eye-outline" title="誰看得到" subtitle="裡面的照片一起改" onPress={() => next("level")} />
          <SheetRow icon="create-outline" title="重新命名" onPress={() => next("name")} />
          <SheetRow icon="arrow-up-outline" title="往前移" disabled={first} why={first ? "已經是第一本" : undefined} onPress={() => close(() => onMove(-1))} />
          <SheetRow icon="arrow-down-outline" title="往後移" disabled={last} why={last ? "已經是最後一本" : undefined} onPress={() => close(() => onMove(1))} />
          <SheetRow icon="trash-outline" title="刪除資料夾" subtitle="照片不會刪掉，會回到最外面" danger onPress={() => close(onDrop)} />
        </>
      ) : null}
    </>
  );
}
