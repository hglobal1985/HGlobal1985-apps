/**
 * 照片牆（相簿、中心的海報和照片同一個）：點了放大、長按開始複選、兩指打開或捏起來換一列幾張（選單裡也可以）。
 *   const wall = useWall({ shots, ratio, album: "here", more });
 *   <Screen footer={wall.footer}>{wall.view}</Screen>
 * books＝排在照片前面的相簿：和照片同一個格子、同樣大小、一起縮放、一起選（杜杜龍 2027-01-01）。
 * also＝接在下面、另外有標題的一批（搜尋的「意思相近的」）；放大時左右滑、複選，兩批算在一起。
 */
import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useRoom, useTheme } from "@kit/theme";
import { useLayer } from "@kit/layers";
import { kv } from "@kit/store";
import { Button, fullUrl, HoldBar, type HoldItem, lazyPart, List, type MenuItem, saveImages, Section, shareIcon, shareLink, Text, usePinch } from "@kit/ui";
import type { PhotoScope } from "@shared/gate.ts";
import type { AlbumShot } from "@shared/walk/album.ts";
import { did } from "../achieve/did.ts";
import { AddSheet } from "../lists/add.tsx";
import { BookThumb, Thumb } from "./parts.tsx";
import type { PhotoViewerProps, ViewShot } from "./viewer.tsx";

export const PhotoViewer = lazyPart(() => import("./viewer.tsx"));
/** 這張照片在哪一本相簿。 */
export const albumOf = (x: AlbumShot): string => x.path.split("/").slice(0, 4).join("/");
/** w＝縮圖用多寬顯示：放大時先墊著那一張。 */
export const viewShot = (x: AlbumShot, w: number): ViewShot => ({ id: x.id, src: x.pic.src, title: [x.title, x.on?.replaceAll("-", "/")].filter(Boolean).join("　"), video: x.video, w, path: x.path });
const KEY = "album:size";
/** 一次最多傳幾張的網址。 */
const SHARE_MAX = 20;
const NONE: readonly AlbumShot[] = [];
/** 照片牆上的一本相簿。 */
export type WallBook = { id: string; title: string; /** 這一本自己的網址，分享用。 */ path: string; shots: readonly AlbumShot[]; /** 左上角「誰看得到」的記號；不給就不放。 */ who?: PhotoScope; onOpen: () => void };
const NO_BOOKS: readonly WallBook[] = [];
type Cell = { id: string; book: WallBook } | { id: string; shot: AlbumShot };
/** 「2 張、1 本相簿」。 */
export const pickedText = (photos: number, books: number): string => [photos || !books ? `${photos} 張` : "", books ? `${books} 本相簿` : ""].filter(Boolean).join("、");
type WallProps = {
  shots: readonly AlbumShot[];
  books?: readonly WallBook[];
  ratio: number;
  /** 放大後按「縮圖檢視」：here＝就是這一頁，也可以給一本相簿的網址；沒給＝打開那一張所在的相簿。 */
  album?: string;
  /** 一張縮圖至少多寬（決定預設一列幾張）；不給照形狀。 */
  cell?: number;
  /** 縮圖下面那一條大按鈕（有重播）。 */
  mark?: (x: AlbumShot) => { label: string; href: string } | undefined;
  /** 縮圖左上角「誰看得到」的記號；不給就不放。 */
  who?: (x: AlbumShot) => PhotoScope | undefined;
  /** 放大以後「⋯」和長按多放的、下面多放的。 */
  extra?: Pick<PhotoViewerProps, "more" | "under">;
  /** 放大看了一張。 */
  onZoom?: () => void;
  /** 網址指到的那一張：一進來就放大。 */
  open?: string | null;
  more?: (() => void) | null;
  empty?: ReactNode;
  also?: { title: string; shots: readonly AlbumShot[] };
  /** 選了照片以後下面那一排：平常是下載、分享、收藏；能整理的地方（中心相簿）在這裡多放、換順序。放不下的自動收進「更多」。 */
  acts?: (base: Record<"save" | "share" | "list", HoldItem>, chosen: readonly AlbumShot[], done: () => void, books: readonly WallBook[]) => HoldItem[];
};
export function useWall({ shots: first, books = NO_BOOKS, ratio, album, open, more, empty, also, cell, mark, who, extra, onZoom, acts }: WallProps): { view: ReactNode; footer: ReactNode; tools: MenuItem[] } {
  const { sp } = useTheme();
  const room = useRoom("wide");
  const base = Math.max(cell && cell > 130 ? 2 : 3, Math.floor(room / sp(cell ?? (ratio < 1 ? 122 : 116))));
  // 比預設多幾張、少幾張；記在這台裝置。
  const [step, setStep] = useState(() => Number(kv.get(KEY)) || 0);
  const cols = Math.min(base + 3, Math.max(1, base + step));
  const resize = useCallback(
    (by: 1 | -1) =>
      setStep((old) => {
        const next = Math.min(3, Math.max(1 - base, old - by));
        kv.set(KEY, String(next));
        return next;
      }),
    [base],
  );
  const pinch = usePinch(resize);
  const next = also?.shots ?? NONE;
  const shots = next.length ? [...first, ...next] : first;
  // undefined＝還沒動過：網址有指到某一張就先放大那一張。
  const [zoom, setZoom] = useState<string | null>();
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [list, setList] = useState(false);
  useLayer(!!picked, () => setPicked(null));
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const at = shots.findIndex((x) => x.id === (zoom === undefined ? open : zoom));
  const chosen = picked ? shots.filter((x) => picked.has(x.id)) : [];
  const taken = picked ? books.filter((x) => picked.has(x.id)) : [];
  const every = [...books, ...shots];
  const hold = (id: string) => ({ picked: picked ? picked.has(id) : undefined, onLongPress: () => toggle(id) });
  const w = Math.round(room / cols);
  const wall = (items: readonly AlbumShot[], last: boolean, front: readonly WallBook[] = NO_BOOKS) => (
    <List
      items={[...front.map((book): Cell => ({ id: book.id, book })), ...items.map((shot): Cell => ({ id: shot.id, shot }))]}
      keyOf={(x) => x.id}
      columns={cols}
      gap={4}
      rowHeight={w / ratio}
      more={last ? more : undefined}
      empty={last ? empty : undefined}
      render={(x) =>
        "book" in x ? (
          <BookThumb title={x.book.title} pic={x.book.shots[0]?.pic ?? null} count={x.book.shots.length} w={w} ratio={ratio} who={x.book.who} {...hold(x.id)} onPress={() => (picked ? toggle(x.id) : x.book.onOpen())} />
        ) : (
          <Thumb x={x.shot} w={w} ratio={ratio} mark={mark?.(x.shot)} who={who?.(x.shot)} {...hold(x.id)} onPress={() => (picked ? toggle(x.id) : (onZoom?.(), setZoom(x.id)))} />
        )
      }
    />
  );
  const tools: MenuItem[] = [
    { label: "照片大一點", icon: "add-circle-outline", why: cols <= 1 ? "已經最大了" : undefined, onPress: () => resize(1) },
    { label: "照片小一點", icon: "remove-circle-outline", why: cols >= base + 3 ? "已經最小了" : undefined, onPress: () => resize(-1) },
    { label: acts ? "選好幾張來整理" : "選好幾張來下載", sub: books.length ? "也可以長按一張照片、一本相簿" : "也可以長按一張照片", icon: "checkmark-circle-outline", why: every.length ? undefined : "這裡沒有照片", onPress: () => setPicked(new Set()) },
  ];
  const count = chosen.length + taken.length;
  const none = count ? undefined : "先點要的照片";
  const one = none ?? (taken.length ? "相簿不能整本收藏，打開以後收藏裡面的照片" : chosen.length > 1 ? "一次只能收藏一張" : undefined);
  /** 要下載的：選的照片，加上選的相簿裡面全部的照片。 */
  const files = [...new Map([...chosen, ...taken.flatMap((x) => x.shots)].map((x) => [x.id, x])).values()];
  const save = () => {
    did("download_image");
    void saveImages(files.map((x) => ({ url: x.video ?? x.pic.src, name: x.title }))).then((ok) => ok && setPicked(null));
  };
  const share = () => {
    did("share");
    // 一張一張「名稱＋網址」；最後一張的網址由分享那邊接上去。
    const say = [...taken, ...chosen].map((x) => [x.title, fullUrl(x.path)] as const);
    const text = say.map(([name, url], i) => (i < say.length - 1 ? `${name}\n${url}\n` : name)).join("\n");
    void shareLink({ title: count > 1 ? `${pickedText(chosen.length, taken.length)}（寰宇行動大學）` : say[0]![0], text, url: say.at(-1)![1] }).then((ok) => ok && setPicked(null));
  };
  const done = () => setPicked(null);
  const keys = {
    save: { key: "save", label: "下載", icon: "download-outline", why: none ?? (files.length ? undefined : "這本相簿還沒有照片"), act: save },
    share: { key: "share", label: "分享", icon: shareIcon(), why: none ?? (count > SHARE_MAX ? `一次最多分享 ${SHARE_MAX} 張` : undefined), act: share },
    list: { key: "list", label: "收藏", icon: "ph-bookmark-simple", why: one, act: () => setList(true) },
  } satisfies Record<string, HoldItem>;
  return {
    tools,
    view: (
      <View {...pinch} style={{ gap: sp(14) }}>
        {first.length || books.length || !next.length ? wall(first, !next.length, books) : null}
        {also && next.length ? (
          <Section title={also.title} icon="ph-sparkle-fill" look="plain" gap={6}>
            {wall(next, true)}
          </Section>
        ) : null}
        {at >= 0 ? (
          <PhotoViewer
            shots={shots.map((x) => viewShot(x, w))}
            start={at}
            {...extra}
            album={album ?? albumOf(shots[at]!)}
            onIndex={(i) => {
              setZoom(shots[i]!.id);
              if (i > shots.length - 8) more?.();
            }}
            onClose={() => setZoom(null)}
          />
        ) : null}
      </View>
    ),
    footer: picked ? (
      <View style={{ gap: sp(4) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Button size="small" variant="cancel" label="取消" onPress={() => setPicked(null)} />
          <Text center bold style={{ flex: 1 }}>{`已選 ${pickedText(chosen.length, taken.length)}`}</Text>
          <Button size="small" variant="secondary" label={count === every.length ? "全不選" : "全選"} onPress={() => setPicked(new Set(count === every.length ? [] : every.map((x) => x.id)))} />
        </View>
        <HoldBar items={acts?.(keys, chosen, done, taken) ?? [keys.save, keys.share, keys.list]} />
        {list && chosen[0] ? <AddSheet what={{ kind: "photo", id: chosen[0].id }} title={chosen[0].title} onClose={() => (setList(false), setPicked(null))} /> : null}
      </View>
    ) : null,
  };
}
