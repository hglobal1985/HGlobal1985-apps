/** 活動海報、中心的照片：照活動日期排，打字就能找圖上的字。課程的海報要到課程裡換。 */
import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { AdminTag, Button, EmptyState, Field, flashFail, Icon, lazyPart, Menu, type MenuItem, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { norm, wordsOf } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import { albumSlug, type AlbumShot } from "@shared/walk/album.ts";
import type { CenterPage, Photo, Poster } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import type { ViewShot } from "../albums/viewer.tsx";
import { useWall } from "../albums/wall.tsx";

const EditPhoto = lazyPart(() => import("./edit-photo"));
const OrderPhotos = lazyPart(() => import("./order-photos"));

/** 這個中心在相簿裡的那一本。 */
export const albumPath = (d: CenterPage, group: "edm" | "cover" | "schedule"): string => `/album/${group}/${encodeURIComponent(albumSlug(d.unitName))}`;
/** 一次刪很多張；可以復原。 */
export function dropMany(url: string, ids: readonly string[]): void {
  const fresh = () => refresh(url, "/albums");
  void api<{ undo: UndoInfo }>("POST", `${url}/photos/drop`, { ids })
    .then(({ undo }) => {
      void fresh();
      undoBar(undo, fresh);
    })
    .catch(flashFail);
}
export const Posters = ({ d, url }: { d: CenterPage; url: string }) => <PhotoWall list={d.posters} d={d} url={url} group="edm" empty="還沒有活動海報" />;

const courseOf = (x: Photo): Poster["course"] => ("course" in x ? (x as Poster).course : null);
/** 這張海報的活動已經有重播。 */
const replayOf = (x: Photo | undefined): Poster["replay"] => (x && "replay" in x ? (x as Poster).replay : null);
type WallProps = {
  list: readonly (Photo | Poster)[];
  /** 打字時翻哪些（相簿：每一本都找）；不給就是 list。 */
  pool?: readonly (Photo | Poster)[];
  d: CenterPage;
  url: string;
  group: "edm" | "cover";
  empty: string;
  /** 搜尋那一排下面、照片上面放的（一本一本的相簿）；正在找字的時候收起來。 */
  head?: ReactNode;
  /** 「⋯」多放的。 */
  menu?: MenuItem[];
  acts?: Parameters<typeof useWall>[0]["acts"];
};
/** 一面照片牆：和相簿同一個（點了放大、長按開始選、兩指換大小）；多了搜尋，可以編輯的人在放大後的「⋯」改日期、刪除，長按選好幾張一起整理。 */
export function PhotoWall({ list, pool = list, d, url, group, empty, head, menu = [], acts }: WallProps) {
  const { c, sz, sp } = useTheme();
  const { gutter } = useLayout();
  const [q, setQ] = useState("");
  const [fix, setFix] = useState<Photo | null>(null);
  const [order, setOrder] = useState(false);
  const album = albumPath(d, group);
  const ratio = group === "edm" ? 3 / 4 : 1;
  const byId = useMemo(() => new Map(pool.map((x) => [x.id, x])), [pool]);
  const asking = !!q.trim();
  const shown = useMemo(() => {
    const ask = wordsOf(q);
    const shots = (ask.length ? pool : list).map((x): AlbumShot & { find: string } => {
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
    });
    return ask.length ? shots.filter((x) => ask.every((word) => x.find.includes(word))) : shots;
  }, [list, pool, q, album, d.name]);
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
  /** 海報：選好幾張一起刪；課程的海報要到課程裡換。 */
  const drops: WallProps["acts"] = (base, chosen, done) => {
    const why = base.save.why ?? (chosen.some((x) => byId.has(x.id) && courseOf(byId.get(x.id)!)) ? "選到課程的海報了，那幾張要到課程裡換" : !d.edit && chosen.some((x) => !d.mine?.includes(x.id)) ? "只能刪自己傳的" : undefined);
    return [base.save, base.share, base.list, { key: "drop", label: "刪除", icon: "trash-outline", danger: true, why, act: () => (dropMany(url, chosen.map((x) => x.id)), done()) }];
  };
  const wall = useWall({
    shots: shown,
    ratio,
    album,
    cell: ratio < 1 ? 158 : 118,
    mark: (x) => {
      const to = replayOf(byId.get(x.id));
      return to ? { label: "有重播", href: to.path } : undefined;
    },
    extra: { more, under },
    onZoom: group === "edm" ? () => did("edm_zoom") : undefined,
    acts: acts ?? (group === "edm" && (d.edit || d.add) ? drops : undefined),
    empty: asking ? <EmptyState compact icon="search-outline" title={`找不到「${q.trim()}」`} body="換一個詞，或把字清掉看全部。" /> : <EmptyState compact icon="images-outline" title={empty} />,
  });
  if (!pool.length && !head) return <EmptyState icon="images-outline" title={empty} body={d.edit || d.add ? "按上面的＋上傳。" : undefined} />;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder={`找 ${pool.length} 張裡的字、日期`} clearable />
        </View>
        <Menu items={[...menu, ...wall.tools, { label: "打開完整的相簿", icon: "images-outline", onPress: () => go(album) }]} />
      </View>
      {asking ? null : head}
      {d.edit && group === "cover" && !asking && list.length > 1 ? (
        // 只有能管理這個中心的人看得到：標出來，才知道會員那邊沒有這一顆（杜杜龍 2026-12-30）。
        <Press onPress={() => setOrder(true)} label="排照片的順序（管理員專用）" style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), paddingHorizontal: sp(12), paddingVertical: sp(8), borderRadius: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.gold, backgroundColor: c.surface }}>
          <Icon name="swap-vertical" size={22} color={c.accentText} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(6) }}>
              <Text bold>排照片的順序</Text>
              <AdminTag />
            </View>
            <Text variant="caption" tone="muted">
              會員看不到這一格
            </Text>
          </View>
          <Icon name="chevron-forward" size={20} color={c.textMuted} />
        </Press>
      ) : null}
      {wall.view}
      {wall.footer ? <View style={[{ bottom: 0, zIndex: 4, marginHorizontal: -gutter, paddingHorizontal: gutter, paddingVertical: sp(8), backgroundColor: c.bar, boxShadow: shadow.nav }, { position: "sticky" } as object]}>{wall.footer}</View> : null}
      {fix ? <EditPhoto photo={fix} url={url} onClose={() => setFix(null)} /> : null}
      {order ? <OrderPhotos list={list} url={url} onClose={() => setOrder(false)} /> : null}
    </>
  );
}
