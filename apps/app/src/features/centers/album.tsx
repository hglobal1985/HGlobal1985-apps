/**
 * 中心的「相簿」和「EDM」分頁，同一個（杜杜龍 2026-12-31：比照 LINE 雲頻道，兩邊同一套）：一本一本的相簿和還沒放進去的照片排在同一面牆上，大小、記號、長按選取都一樣，相簿只多了寫名稱的橫幅（2027-01-01）；點一本進去看。
 * 長按照片或相簿選好幾個，下面那一排：誰看得到、搬移、新相簿、排序、改日期、換封面、必播、剪下、分享、改名、刪除、下載、收藏，放不下的自動收進「更多」；相簿做不到的按了說原因。
 * 打開一本以後，版面一點都不動（杜杜龍 2027-01-01：跳來跳去會暈）：返回在搜尋框左邊、相簿的名稱在上方工具列，這一本的功能在＋裡面。
 * 縮圖左上角的記號（誰看得到）、整理的那幾顆，只有可以改這個中心的人看得到。＋：只能傳的人直接選照片，能改的人打開一格一格的功能。傳的會放進現在打開的這一本。
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useLayer } from "@kit/layers";
import { createStore } from "@kit/store";
import { BottomSheet, Button, flashFail, flashText, type GridItem, type HoldItem, lazyPart, SheetRow, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { PHOTO_SCOPE_TEXT, type PhotoScope } from "@shared/gate.ts";
import { CENTER_ALBUM_NAME, type CenterAlbum as Album, type CenterPage, type Photo, type Poster } from "@shared/walk/center.ts";
import { pickedText } from "../albums/wall.tsx";
import { NameSheet } from "../locker/name-sheet.tsx";
import { ShareSheet } from "../share/share-button.tsx";
import { type AlbumAct, AlbumMenu, CoverSheet, DaySheet, ScopeSheet } from "./album-sheets.tsx";
import { type Book, courseOf, dropMany, PhotoWall, type WallActs } from "./posters.tsx";

const OrderPhotos = lazyPart(() => import("./order-photos"));
const ReelSheet = lazyPart(() => import("./reel-sheet"));

/** 打開的是哪一本，寫在網址上才分享得出去。 */
export const albumHref = (d: Pick<CenterPage, "path">, a: Album): string => `${d.path}?tab=${a.use ?? "album"}&book=${encodeURIComponent(a.id)}`;
/** 剪下來、等著貼到別本的照片。 */
const cut = createStore<{ url: string; ids: string[] } | null>(null);

/** 改一件事，存好就重讀、可以復原。 */
export async function put(url: string, method: "POST" | "PUT" | "DELETE", path: string, body?: object): Promise<boolean> {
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
/** 選好的照片和相簿。 */
type Chosen = { ids: string[]; albums: string[] };
const many = (url: string, { ids, albums }: Chosen, to: { album?: string; scope?: PhotoScope; title?: string; off?: boolean; must?: boolean; on?: string }): Promise<boolean> => put(url, "PUT", "/photos/many", { ids, ...(albums.length ? { albums } : {}), ...to });
const NOBODY: Chosen = { ids: [], albums: [] };

type What = "level" | "move" | "name" | "new" | "sort" | "day" | "cover";
type Props = { d: CenterPage; url: string; /** cover＝相簿、edm＝活動海報。 */ use: "cover" | "edm"; /** 打開的那一本；null＝最外面。 */ book: string | null; onBook: (id: string | null) => void; /** 按了上方工具列的＋（能改的人）：打開功能面板。 */ plus: boolean; onPlus: (on: boolean) => void; /** 選照片上傳（放進現在打開的這一本）。 */ onUpload: () => void };
export function CenterAlbum({ d, url, use, book, onBook, plus, onPlus, onUpload }: Props) {
  const edm = use === "edm";
  const all: readonly (Photo | Poster)[] = edm ? d.posters : d.photos;
  const albums = useMemo(() => (d.albums ?? []).filter((a) => (a.use ?? "cover") === use), [d.albums, use]);
  const now = albums.find((a) => a.id === book) ?? null;
  const [side, setSide] = useState<"menu" | "share" | "reel" | null>(null);
  const [act, setAct] = useState<{ what: What; on: Chosen; done: () => void } | null>(null);
  const held = cut.use();
  useLayer(!!now, () => onBook(null), { inside: true });
  const inside = (id: string | null) => all.filter((p) => (id === null ? !p.album || !albums.some((a) => a.id === p.album) : p.album === id));
  const list = inside(now?.id ?? null);
  /** 相簿只在最外面：相簿裡面不能再放相簿。 */
  const shelf = useMemo(
    () => (now ? [] : albums.map((a): Book => ({ id: a.id, title: a.title, path: albumHref({ path: d.path }, a), who: d.edit ? a.scope : undefined, cover: a.cover, list: all.filter((p) => p.album === a.id), onOpen: () => onBook(a.id) }))),
    [now, albums, all, d.path, d.edit, onBook],
  );
  /** 排得動的：課程的海報跟著課程的日期。 */
  const mine = list.filter((p) => !courseOf(p));
  const byId = new Map(all.map((p) => [p.id, p]));

  const acts: WallActs = (base, shots, done, books) => {
    const on: Chosen = { ids: shots.map((x) => x.id), albums: books.map((x) => x.id) };
    const n = on.ids.length + on.albums.length;
    const none = (n ? undefined : "先點要的照片") ?? (shots.some((x) => byId.has(x.id) && courseOf(byId.get(x.id)!)) ? "課程的海報要到課程裡換" : undefined);
    /** 只有照片做得到的。 */
    const flat = none ?? (on.albums.length ? "相簿不行，請只選照片" : undefined);
    const open = (what: What) => () => setAct({ what, on, done });
    /** 選的每一張都已經是必播：這一顆變成取消。 */
    const pinned = n > 0 && on.ids.every((id) => byId.get(id)?.must);
    const inBook = albums.find((a) => a.id === on.albums[0]);
    const coverWhy = now
      ? (none ?? (n > 1 ? "一次只能選一張當封面" : undefined))
      : n !== 1 || !inBook ? "先選一本相簿" : inside(inBook.id).length ? undefined : "這本相簿還沒有照片";
    const mayDrop = d.edit || (!on.albums.length && on.ids.every((id) => d.mine?.includes(id)));
    const drop: HoldItem = { key: "drop", label: "刪除", icon: "trash-outline", danger: true, why: none ?? (mayDrop ? undefined : "只能刪自己傳的照片"), act: () => (dropMany(url, on.ids, on.albums), done()) };
    if (!d.edit) return d.add ? [base.save, base.share, base.list, drop] : [base.save, base.share, base.list];
    return [
      { key: "level", label: "誰看得到", icon: "eye-outline", why: none, act: open("level") },
      { key: "move", label: "搬移", icon: "folder-open-outline", why: flat, act: open("move") },
      // 沒有先選照片也可以開一個空的。
      { key: "new", label: "新相簿", icon: "ph-folder-plus", why: n ? flat : undefined, act: open("new") },
      { key: "sort", label: "排序", icon: "swap-vertical", why: mine.length > 1 || shelf.length > 1 ? undefined : "這裡只有一張，不用排", act: open("sort") },
      { key: "day", label: "改日期", icon: "calendar-outline", why: none, act: open("day") },
      { key: "cover", label: now ? "設封面" : "換封面", icon: "image-outline", why: coverWhy, act: now ? () => void put(url, "PUT", `/albums/${now.id}`, { cover: on.ids[0] }).then((ok) => ok && done()) : open("cover") },
      { key: "must", label: pinned ? "取消必播" : "必播", icon: pinned ? "ph-push-pin-slash" : "ph-push-pin", why: flat ?? (on.ids.some((id) => byId.get(id)?.video) ? "短片不會在中心封面播" : undefined), act: () => void many(url, on, { must: !pinned }).then((ok) => ok && done()) },
      { key: "cut", label: "剪下", icon: "cut-outline", why: flat, act: () => (cut.set({ url, ids: on.ids }), done(), flashText(`已剪下 ${on.ids.length} 張，打開要放的相簿再按「貼到這裡」`)) },
      base.share,
      { key: "name", label: "改名", icon: "create-outline", why: none ?? (n > 1 ? "一次只能改一個名稱" : undefined), act: open("name") },
      drop,
      base.save,
      base.list,
    ];
  };
  const paste = held?.url === url && d.edit ? <Paste ids={held.ids} here={held.ids.every((id) => (byId.get(id)?.album ?? null) === (now?.id ?? null))} onPaste={() => void many(url, { ids: held.ids, albums: [] }, { album: now?.id ?? "" }).then((ok) => ok && cut.set(null))} /> : null;
  const photo = act && byId.get(act.on.ids[0]!);
  const album = act && albums.find((a) => a.id === act.on.albums[0]);
  /** 選的照片和相簿本身。 */
  const chosenOf = (on: Chosen) => [...on.ids.flatMap((id) => byId.get(id) ?? []), ...on.albums.flatMap((id) => albums.find((a) => a.id === id) ?? [])];
  /** 改日期會動到的照片：選的，加上選的相簿裡面的。 */
  const daysOf = (on: Chosen) => [...on.ids.flatMap((id) => byId.get(id) ?? []), ...on.albums.flatMap(inside)];
  const doAlbum = (x: AlbumAct, a: Album) => {
    if (x === "share") return setSide("share");
    setSide(null);
    if (x === "drop") return void put(url, "DELETE", `/albums/${a.id}`).then((ok) => ok && onBook(null));
    setAct({ what: x, on: x === "sort" ? NOBODY : { ids: [], albums: [a.id] }, done: () => undefined });
  };
  /** ＋打開的那六格：最外面和打開一本以後各一組。 */
  const tools = (base: Record<"pick" | "bigger" | "smaller", GridItem>): GridItem[] => [
    // 選檔案的視窗一定要在手指按下去的那一刻打開，所以先做事再收面板。
    { key: "up", label: edm ? "上傳海報" : d.clip ? "上傳照片短片" : "上傳照片", sub: now ? "放進這一本" : undefined, icon: "cloud-upload-outline", stay: true, act: () => (onUpload(), onPlus(false)) },
    now ? { key: "set", label: "這本的設定", sub: "封面、名稱、誰看得到", icon: "settings-outline", act: () => setSide("menu") } : { key: "new", label: "新相簿", icon: "ph-folder-plus", act: () => setAct({ what: "new", on: NOBODY, done: () => undefined }) },
    { ...base.pick, sub: "也可以長按照片" },
    { key: "reel", label: "中心封面", sub: "幾秒換、放什麼、必播", icon: "ph-slideshow", act: () => setSide("reel") },
    base.bigger,
    base.smaller,
  ];
  /** 放大看一張時「⋯」裡多的。 */
  const one = (x: Photo) => {
    const home = albums.find((a) => a.id === x.album);
    return [
      ...(home && home.cover !== x.id ? [{ label: "設為封面", icon: "image-outline" as const, onPress: () => void put(url, "PUT", `/albums/${home.id}`, { cover: x.id }) }] : []),
      ...(x.video ? [] : [{ label: x.must ? "取消必播" : "指定必播", icon: x.must ? ("ph-push-pin-slash" as const) : ("ph-push-pin" as const), onPress: () => void many(url, { ids: [x.id], albums: [] }, { must: !x.must }) }]),
      { label: x.off ? "放回封面" : "不放封面", icon: "eye-off-outline" as const, onPress: () => void many(url, { ids: [x.id], albums: [] }, { off: !x.off }) },
    ];
  };
  const save = (to: Parameters<typeof many>[2]) => many(url, act?.on ?? NOBODY, to).then((ok) => (ok && act?.done(), ok));
  return (
    <>
      <PhotoWall
        list={list}
        books={shelf}
        pool={all}
        d={d}
        url={url}
        group={use}
        onBack={now ? () => onBook(null) : undefined}
        foot={paste}
        plus={plus ? { title: now ? `「${now.title}」` : edm ? "EDM" : "相簿", items: tools, onClose: () => onPlus(false) } : null}
        one={one}
        empty={now ? "這本相簿還沒有照片" : edm ? "還沒有活動海報" : "還沒有照片"}
        acts={acts}
      />
      {side === "menu" && now ? <AlbumMenu a={now} n={list.length} onAct={(x) => doAlbum(x, now)} onClose={() => setSide((was) => (was === "menu" ? null : was))} /> : null}
      {side === "share" && now ? <ShareSheet title={`${d.name}・${now.title}`} url={albumHref(d, now)} onClose={() => setSide(null)} /> : null}
      {side === "reel" ? <ReelSheet d={d} url={url} onClose={() => setSide(null)} /> : null}
      {act?.what === "level" ? (
        <ScopeSheet
          title={`這 ${pickedText(act.on.ids.length, act.on.albums.length)}誰看得到？`}
          sub={act.on.albums.length ? "相簿裡的照片一起改，之後放進來的也一樣" : undefined}
          now={sameOf(chosenOf(act.on).map((x) => x.scope ?? "all"))}
          off={sameOf(chosenOf(act.on).map((x) => !!x.off))}
          onPick={(scope) => void save({ scope })}
          onOff={(off) => void save({ off })}
          onClose={() => setAct(null)}
        />
      ) : null}
      {act?.what === "day" ? <DaySheet n={daysOf(act.on).length} first={sameOf(daysOf(act.on).map((x) => x.on))} onSave={(on) => save({ on })} onClose={() => setAct(null)} /> : null}
      {act?.what === "cover" && album ? <CoverSheet a={album} list={inside(album.id)} ratio={edm ? 3 / 4 : 1} onPick={(cover) => void put(url, "PUT", `/albums/${album.id}`, { cover }).then((ok) => ok && act.done())} onClose={() => setAct(null)} /> : null}
      {act?.what === "new" ? <NewAlbum url={url} use={use} ids={act.on.ids} onMade={(a) => (act.done(), act.on.ids.length || onBook(a.id))} onClose={() => setAct(null)} /> : null}
      {act?.what === "sort" ? <OrderPhotos list={mine} books={shelf} url={url} use={use} album={now?.id ?? null} onClose={() => (act.done(), setAct(null))} /> : null}
      {act?.what === "move" ? <MoveSheet use={use} albums={albums} at={now?.id ?? null} n={act.on.ids.length} url={url} onPick={(to) => void save({ album: to })} onClose={() => setAct(null)} /> : null}
      {act?.what === "name" && album ? <NameSheet title="重新命名" label="相簿名稱" first={album.title} max={CENTER_ALBUM_NAME} onSave={(title) => save({ title })} onClose={() => setAct(null)} /> : null}
      {act?.what === "name" && photo ? <NameSheet blank title="照片的名稱" label="名稱" first={photo.title ?? ""} max={60} hint="空白＝用中心的名稱" onSave={(title) => save({ title })} onClose={() => setAct(null)} /> : null}
    </>
  );
}
/** 選的這幾個都一樣才回那個值，不一樣是 null。 */
const sameOf = <T,>(list: readonly T[]): T | null => (new Set(list).size === 1 ? list[0]! : null);
function Paste({ ids, here, onPaste }: { ids: readonly string[]; here: boolean; onPaste: () => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button variant="cancel" label="取消" onPress={() => cut.set(null)} />
      <View style={{ flex: 1 }}>
        <Button fullWidth icon="clipboard-outline" label={`把 ${ids.length} 張貼到這裡`} disabled={here} why={here ? "這些照片本來就在這裡，先打開要放的相簿" : undefined} onPress={onPaste} />
      </View>
    </View>
  );
}
/** 新相簿：長按後的工具列、搬移的面板都用這一個；ids＝選好的這幾張直接放進去。 */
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
  return <NameSheet title={ids?.length ? `把 ${ids.length} 張放進新相簿` : "新相簿"} label="相簿名稱" max={CENTER_ALBUM_NAME} onSave={save} onClose={onClose} />;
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
      <SheetRow icon="home-outline" title="最外面（不放進相簿）" selected={at === null} onPress={() => pick("")} />
      {albums.map((a) => (
        <SheetRow key={a.id} icon="images-outline" title={a.title} subtitle={PHOTO_SCOPE_TEXT[a.scope].title} selected={at === a.id} onPress={() => pick(a.id)} />
      ))}
      <SheetRow icon="ph-folder-plus" title="新相簿" onPress={() => setNaming(true)} />
      {naming ? <NewAlbum url={url} use={use} onMade={(a) => pick(a.id)} onClose={() => setNaming(false)} /> : null}
    </>
  );
}
