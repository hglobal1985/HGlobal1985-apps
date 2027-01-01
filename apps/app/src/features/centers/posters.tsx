/** 中心的照片牆：相簿和活動海報同一個（album.tsx）。最新的在前，打字就能找圖上的字、日期、場景和行為。課程的海報要到課程裡換。 */
import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { Button, EmptyState, Field, flashFail, lazyPart, Menu, type MenuItem, undoBar, type UndoInfo } from "@kit/ui";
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
export type Book = Pick<WallBook, "id" | "title" | "path" | "who" | "onOpen"> & { list: readonly (Photo | Poster)[] };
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
  /** 搜尋那一排下面、照片上面放的（打開的相簿叫什麼）；正在找字的時候收起來。 */
  head?: ReactNode;
  /** 「⋯」多放的。 */
  menu?: MenuItem[];
  acts?: WallActs;
};
const NO_BOOKS: readonly Book[] = [];
/** 一面照片牆：和相簿同一個（點了放大、長按開始選、兩指換大小）；多了搜尋，可以編輯的人在放大後的「⋯」改日期、刪除，長按選好幾張一起整理。 */
export function PhotoWall({ list, books = NO_BOOKS, pool = list, d, url, group, empty, head, menu = [], acts }: WallProps) {
  const { c, sp } = useTheme();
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
      shelf: books.filter((b) => hit(norm(b.title))).map(({ list: inside, ...b }): WallBook => ({ ...b, shots: inside.map(shot) })),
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
    cell: ratio < 1 ? 158 : 118,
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
  if (!pool.length && !books.length && !head) return <EmptyState icon="images-outline" title={empty} body={d.edit || d.add ? "按上面的＋上傳。" : undefined} />;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder={`找 ${pool.length} 張裡的字、日期、場景`} clearable />
        </View>
        <Menu items={[...menu, ...wall.tools, { label: "打開完整的相簿", icon: "images-outline", onPress: () => go(album) }]} />
      </View>
      {asking ? null : head}
      {wall.view}
      {wall.footer ? <View style={[{ bottom: 0, zIndex: 4, marginHorizontal: -gutter, paddingHorizontal: gutter, paddingVertical: sp(8), backgroundColor: c.bar, boxShadow: shadow.nav }, { position: "sticky" } as object]}>{wall.footer}</View> : null}
      {fix ? <EditPhoto photo={fix} url={url} onClose={() => setFix(null)} /> : null}
    </>
  );
}
