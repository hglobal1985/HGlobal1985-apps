/** 活動海報、中心的照片：照活動日期排，打字就能找圖上的字。課程的海報要到課程裡換。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useRoom, useTheme } from "@kit/theme";
import { Button, EmptyState, Field, flashText, lazyPart, List, type MenuItem, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { norm, wordsOf } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import { albumSlug, type AlbumShot } from "@shared/walk/album.ts";
import type { CenterPage, Photo, Poster } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import { Thumb } from "../albums/parts.tsx";
import type { ViewShot } from "../albums/viewer.tsx";
import { PhotoViewer, viewShot } from "../albums/wall.tsx";

const EditPhoto = lazyPart(() => import("./edit-photo"));
const OrderPhotos = lazyPart(() => import("./order-photos"));

/** 這個中心在相簿裡的那一本。 */
export const albumPath = (d: CenterPage, group: "edm" | "cover" | "schedule"): string => `/album/${group}/${encodeURIComponent(albumSlug(d.unitName))}`;
export const Posters = ({ d, url }: { d: CenterPage; url: string }) => <PhotoWall list={d.posters} d={d} url={url} group="edm" empty="還沒有活動海報" />;
export const CenterAlbum = ({ d, url }: { d: CenterPage; url: string }) => <PhotoWall list={d.photos} d={d} url={url} group="cover" empty="還沒有照片" />;

const courseOf = (x: Photo): Poster["course"] => ("course" in x ? (x as Poster).course : null);
/** 這張海報的活動已經有重播。 */
const replayOf = (x: Photo | undefined): Poster["replay"] => (x && "replay" in x ? (x as Poster).replay : null);
/** 一面照片牆：有搜尋、點了放大；可以編輯的人在放大後的「⋯」改日期、刪除。 */
function PhotoWall({ list, d, url, group, empty }: { list: readonly (Photo | Poster)[]; d: CenterPage; url: string; group: "edm" | "cover"; empty: string }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [fix, setFix] = useState<Photo | null>(null);
  const [order, setOrder] = useState(false);
  const album = albumPath(d, group);
  const ratio = group === "edm" ? 3 / 4 : 1;
  const room = useRoom("wide");
  const cols = Math.max(ratio < 1 ? 2 : 3, Math.floor(room / sp(ratio < 1 ? 158 : 118)));
  const w = Math.round(room / cols);
  const shown = useMemo(() => {
    const ask = wordsOf(q);
    const shots = list.map((x): AlbumShot & { find: string } => {
      const course = courseOf(x);
      return {
        id: x.id,
        path: course ? `/album/course/${encodeURIComponent(albumSlug(course.title))}/${x.id}` : `${album}/${x.id}`,
        pic: x.pic,
        video: x.video ?? null,
        seconds: x.seconds ?? 0,
        title: course?.title ?? d.name,
        on: x.on,
        at: x.at,
        find: norm([course?.title ?? "", x.on ? `${x.on} ${dayText(x.on)}` : "", x.text].join(" ")),
      };
    });
    return ask.length ? shots.filter((x) => ask.every((word) => x.find.includes(word))) : shots;
  }, [list, q, album, d.name]);
  const remove = (id: string) =>
    void api<{ undo: UndoInfo }>("DELETE", `${url}/photos/${id}`)
      .then(({ undo }) => {
        setOpen(null);
        void refresh(url, "/albums");
        undoBar(undo, () => refresh(url, "/albums"));
      })
      .catch((e) => flashText(errorText(e), "bad"));
  const more = (s: ViewShot): MenuItem[] => {
    const x = list.find((p) => p.id === s.id);
    const course = x && courseOf(x);
    const why = course ? "這是課程的海報，請到課程裡換" : undefined;
    return [
      ...(course && !replayOf(x) ? [{ label: "看這門課", icon: "book-outline" as const, onPress: () => go(course.path) }] : []),
      ...(d.edit ? [{ label: "改日期和文字", icon: "create-outline" as const, why, onPress: () => setFix(x ?? null) }] : []),
      ...(d.edit || d.mine?.includes(s.id) ? [{ label: "刪除", icon: "trash-outline" as const, danger: true, why, onPress: () => remove(s.id) }] : []),
    ];
  };
  const replay = (s: ViewShot) => {
    const to = replayOf(list.find((p) => p.id === s.id));
    return to ? <Button size="small" icon="play-circle" label="看重播" onPress={() => go(to.path)} /> : null;
  };
  if (!list.length) return <EmptyState icon="images-outline" title={empty} body={d.edit || d.add ? "按右下角的＋上傳。" : undefined} />;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder={`找 ${list.length} 張裡的字、日期`} clearable />
        </View>
        <Press href={album} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text bold tone="accent">
            完整版 ›
          </Text>
        </Press>
      </View>
      {d.edit && group === "cover" && list.length > 1 ? (
        <Press onPress={() => setOrder(true)} style={{ alignSelf: "flex-start", minHeight: 40, justifyContent: "center" }}>
          <Text variant="callout" bold tone="accent">
            排照片的順序 ›
          </Text>
        </Press>
      ) : null}
      <List
        items={shown}
        keyOf={(x) => x.id}
        columns={cols}
        gap={ratio < 1 ? 10 : 6}
        rowHeight={w / ratio}
        empty={<EmptyState compact icon="search-outline" title={`找不到「${q.trim()}」`} body="換一個詞，或把字清掉看全部。" />}
        render={(x, i) => (
          <Thumb
            x={x}
            w={w}
            ratio={ratio}
            mark={replayOf(list.find((p) => p.id === x.id)) ? "有重播" : undefined}
            onPress={() => {
              if (group === "edm") did("edm_zoom");
              setOpen(i);
            }}
          />
        )}
      />
      {open !== null && shown.length ? <PhotoViewer shots={shown.map((x) => viewShot(x, w))} start={open} album={album} onClose={() => setOpen(null)} more={more} under={replay} /> : null}
      {fix ? <EditPhoto photo={fix} url={url} onClose={() => setFix(null)} /> : null}
      {order ? <OrderPhotos list={d.photos} url={url} onClose={() => setOrder(false)} /> : null}
    </>
  );
}
