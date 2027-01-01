/** 中心的照片牆：相簿和活動海報同一個（album.tsx）。最新的在前，打字就能找圖上的字、日期、場景和行為。課程的海報要到課程裡換。 */
import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, Field, flashFail, type GridItem, Icon, IconButton, lazyPart, type MenuItem, Press, SheetGrid, Text, undoBar, type UndoInfo } from "@kit/ui";
import { norm, wordsOf } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import { albumSlug, type AlbumShot } from "@shared/walk/album.ts";
import type { CenterPage, Photo, Poster } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import type { ViewShot } from "../albums/viewer.tsx";
import { useWall, type WallBook } from "../albums/wall.tsx";

const EditPhoto = lazyPart(() => import("./edit-photo"));

/** 這個中心在相簿裡的那一本。 */
export const albumPath = (d: CenterPage, group: "edm" | "cover" | "schedule"): string => `/album/${group}/${encodeURIComponent(albumSlug(d.unitName))}`;
/** 一次刪很多張（albums＝也刪這幾本相簿，裡面的照片會留著）；可以復原。 */
export function dropMany(url: string, ids: readonly string[], albums: readonly string[] = []): void {
  const fresh = () => refresh(url, "/albums");
  void api<{ undo: UndoInfo }>("POST", `${url}/photos/drop`, { ids, albums })
    .then(({ undo }) => {
      void fresh();
      undoBar(undo, fresh);
    })
    .catch(flashFail);
}
export const courseOf = (x: Photo): Poster["course"] => ("course" in x ? (x as Poster).course : null);
/** 這張海報的活動已經有重播。 */
const replayOf = (x: Photo | undefined): Poster["replay"] => (x && "replay" in x ? (x as Poster).replay : null);
/** 排在照片前面的一本相簿。 */
export type Book = Pick<WallBook, "id" | "title" | "path" | "who" | "onOpen"> & { list: readonly (Photo | Poster)[]; /** 自己挑的封面是哪一張。 */ cover?: string };
/** 這一本的封面：自己挑的那一張；沒挑過、那一張不在了就是最前面的。 */
export const coverOf = (list: readonly Photo[], cover?: string): Photo | null => list.find((p) => p.id === cover) ?? list[0] ?? null;
/** 相簿和 EDM 搜尋框裡的提示（杜杜龍 2027-01-01 定的字）。 */
const HINT = "搜圖文/日期/場景/物品/行為";
/** 長按選好以後下面那一排。 */
export type WallActs = NonNullable<Parameters<typeof useWall>[0]["acts"]>;
type WallProps = {
  list: readonly (Photo | Poster)[];
  /** 這裡的相簿；打字時照名稱找。 */
  books?: readonly Book[];
  /** 打字時翻哪些（相簿：每一本都找）；不給就是 list。 */
  pool?: readonly (Photo | Poster)[];
  d: CenterPage;
  url: string;
  group: "edm" | "cover";
  empty: string;
  /** 打開了一本相簿：搜尋框左邊放「返回」，照片的位置不動（杜杜龍 2027-01-01：不可以跳來跳去）。 */
  onBack?: () => void;
  /** 貼在最下面的一條（貼上剪下來的照片）；正在選的時候讓給工具列。 */
  foot?: ReactNode;
  /** 上方工具列的＋打開的面板：base＝選好幾張、放大、縮小。 */
  plus?: { title: string; items: (base: Record<"pick" | "bigger" | "smaller", GridItem>) => GridItem[]; onClose: () => void } | null;
  /** 放大看一張時「⋯」多放的。 */
  one?: (x: Photo) => MenuItem[];
  acts?: WallActs;
};
const NO_BOOKS: readonly Book[] = [];
/** 一面照片牆：和相簿同一個（點了放大、長按開始選、兩指換大小）；多了搜尋，右邊直接進完整相簿；可以編輯的人在放大後的「⋯」改日期、刪除，長按選好幾張一起整理，其他的在上方工具列的＋。 */
export function PhotoWall({ list, books = NO_BOOKS, pool = list, d, url, group, empty, onBack, foot, plus, one, acts }: WallProps) {
  const { c, sp, sz } = useTheme();
  const { gutter } = useLayout();
  const [q, setQ] = useState("");
  const [fix, setFix] = useState<Photo | null>(null);
  const album = albumPath(d, group);
  const ratio = group === "edm" ? 3 / 4 : 1;
  const byId = useMemo(() => new Map(pool.map((x) => [x.id, x])), [pool]);
  const asking = !!q.trim();
  const { shown, shelf } = useMemo(() => {
    const ask = wordsOf(q);
    const shot = (x: Photo | Poster): AlbumShot & { find: string } => {
      const course = courseOf(x);
      return {
        id: x.id,
        path: course ? `/album/course/${encodeURIComponent(albumSlug(course.title))}/${x.id}` : `${album}/${x.id}`,
        pic: x.pic,
        video: x.video ?? null,
        seconds: x.seconds ?? 0,
        title: course?.title ?? (x.title || d.name),
        on: x.on,
        at: x.at,
        find: norm([course?.title ?? "", x.title ?? "", x.on ? `${x.on} ${dayText(x.on)}` : "", x.text].join(" ")),
      };
    };
    const hit = (find: string) => ask.every((word) => find.includes(word));
    return {
      shown: (ask.length ? pool : list).map(shot).filter((x) => hit(x.find)),
      shelf: books.filter((b) => hit(norm(b.title))).map(({ list: inside, cover, ...b }): WallBook => ({ ...b, pic: coverOf(inside, cover)?.pic ?? null, shots: inside.map(shot) })),
    };
  }, [list, books, pool, q, album, d.name]);
  const remove = (id: string) =>
    void api<{ undo: UndoInfo }>("DELETE", `${url}/photos/${id}`)
      .then(({ undo }) => {
        void refresh(url, "/albums");
        undoBar(undo, () => refresh(url, "/albums"));
      })
      .catch(flashFail);
  const more = (s: ViewShot): MenuItem[] => {
    const x = byId.get(s.id);
    const [course, to] = [x && courseOf(x), replayOf(x)];
    const why = course ? "這是課程的海報，請到課程裡換" : undefined;
    return [
      ...(to ? [{ label: "看重播", icon: "play-circle-outline" as const, onPress: () => go(to.path) }] : course ? [{ label: "看這門課", icon: "book-outline" as const, onPress: () => go(course.path) }] : []),
      ...(d.edit ? [{ label: "改名稱、日期和文字", icon: "create-outline" as const, why, onPress: () => setFix(x ?? null) }] : []),
      ...(d.edit && x && !course ? (one?.(x) ?? []) : []),
      ...(d.edit || d.mine?.includes(s.id) ? [{ label: "刪除", icon: "trash-outline" as const, danger: true, why, onPress: () => remove(s.id) }] : []),
    ];
  };
  const under = (s: ViewShot) => {
    const to = replayOf(byId.get(s.id));
    return to ? <Button size="small" icon="play-circle" label="看重播" onPress={() => go(to.path)} /> : null;
  };
  const wall = useWall({
    shots: shown,
    books: shelf,
    ratio,
    album,
    size: group === "edm" ? "edm" : "album",
    mark: (x) => {
      const to = replayOf(byId.get(x.id));
      return to ? { label: "有重播", href: to.path } : undefined;
    },
    extra: { more, under },
    onZoom: group === "edm" ? () => did("edm_zoom") : undefined,
    acts,
    // 只有可以改的人看得到這個記號；課程的海報照課程的設定，不放。
    who: d.edit ? (x) => (byId.has(x.id) && !courseOf(byId.get(x.id)!) ? (byId.get(x.id)!.scope ?? "all") : undefined) : undefined,
    empty: asking ? <EmptyState compact icon="search-outline" title={`找不到「${q.trim()}」`} body="換一個詞，或把字清掉看全部。" /> : <EmptyState compact icon="images-outline" title={empty} />,
  });
  const [bigger, smaller, pick] = wall.tools as [MenuItem, MenuItem, MenuItem];
  const grid = (key: string, x: MenuItem, label: string, stay?: boolean): GridItem => ({ key, label, icon: x.icon!, why: x.why, stay, act: () => x.onPress?.() });
  const sheet = plus ? (
    <BottomSheet title={plus.title} onClose={plus.onClose}>
      <SheetGrid items={plus.items({ pick: grid("pick", pick, "選取整理"), bigger: grid("bigger", bigger, "照片大一點", true), smaller: grid("smaller", smaller, "照片小一點", true) })} />
    </BottomSheet>
  ) : null;
  if (!pool.length && !books.length)
    return (
      <>
        <EmptyState icon="images-outline" title={empty} body={d.edit || d.add ? "按上面的＋上傳。" : undefined} />
        {sheet}
      </>
    );
  const low = wall.footer ?? foot;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        {onBack ? (
          <Press label="返回，回到最外面" onPress={onBack} style={{ minHeight: sz(50), flexDirection: "row", alignItems: "center", gap: 1, marginLeft: -sp(6), paddingRight: sp(6) }}>
            <Icon name="chevron-back" size={24} color={c.accentText} />
            <Text bold tone="accent" lines={1}>
              返回
            </Text>
          </Press>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder={HINT} fitHint clearable />
        </View>
        <IconButton icon="albums-outline" label="打開完整相簿" size={28} color={c.accentText} href={album} />
      </View>
      {wall.view}
      {low ? <View style={[{ bottom: 0, zIndex: 4, marginHorizontal: -gutter, paddingHorizontal: gutter, paddingVertical: sp(8), backgroundColor: c.bar, boxShadow: shadow.nav }, { position: "sticky" } as object]}>{low}</View> : null}
      {fix ? <EditPhoto photo={fix} url={url} onClose={() => setFix(null)} /> : null}
      {sheet}
    </>
  );
}
