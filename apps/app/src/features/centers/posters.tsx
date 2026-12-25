/** 活動海報：照活動日期排，打字就能找圖上的字。課程的海報要到課程裡換。 */
import { useMemo, useState } from "react";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { CardGrid, EmptyState, Field, flashText, fromPic, Icon, Img, lazyPart, type MenuItem, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { View } from "react-native";
import { norm, wordsOf } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import type { CenterPage, Photo, Poster } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import type { ViewShot } from "../albums/viewer.tsx";

const PhotoViewer = lazyPart(() => import("../albums/viewer"));
const EditPhoto = lazyPart(() => import("./edit-photo"));

export const Posters = ({ d, url }: { d: CenterPage; url: string }) => <PhotoWall list={d.posters} d={d} url={url} ratio={3 / 4} empty="還沒有活動海報" />;
export const CenterAlbum = ({ d, url }: { d: CenterPage; url: string }) => <PhotoWall list={d.photos} d={d} url={url} ratio={1} empty="還沒有照片" />;

const titleOf = (x: Photo, name: string): string => ("course" in x && (x as Poster).course?.title) || name;
/** 一面照片牆：有搜尋、點了放大；可以編輯的人在放大後的「⋯」改日期、刪除。 */
function PhotoWall({ list, d, url, ratio, empty }: { list: readonly (Photo | Poster)[]; d: CenterPage; url: string; ratio: number; empty: string }) {
  const { c, sp } = useTheme();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [fix, setFix] = useState<Photo | null>(null);
  const words = wordsOf(q);
  const shown = useMemo(() => {
    const ask = wordsOf(q);
    return ask.length ? list.filter((x) => { const all = norm([titleOf(x, ""), x.on ? `${x.on} ${dayText(x.on)}` : "", x.text].join(" ")); return ask.every((w) => all.includes(w)); }) : list;
  }, [list, q]);
  const wide = ratio === 1 ? 130 : 190;
  const shots: ViewShot[] = shown.map((x) => ({ id: x.id, src: x.pic.src, title: [titleOf(x, d.name), x.on ? dayText(x.on) : ""].filter(Boolean).join("　"), video: x.video, w: wide }));
  const zoom = (i: number) => {
    if (ratio !== 1) did("edm_zoom");
    setOpen(i);
  };
  const remove = (id: string) =>
    void api<{ undo: UndoInfo }>("DELETE", `${url}/photos/${id}`)
      .then(({ undo }) => {
        setOpen(null);
        void refresh(url);
        undoBar(undo, () => refresh(url));
      })
      .catch((e) => flashText(errorText(e), "bad"));
  const more = (s: ViewShot): MenuItem[] => {
    const x = list.find((p) => p.id === s.id);
    const why = x && "course" in x && x.course ? "這是課程的海報，請到課程裡換" : undefined;
    return [
      { label: "改日期和文字", icon: "create-outline", why, onPress: () => setFix(x ?? null) },
      { label: "刪除", icon: "trash-outline", danger: true, why, onPress: () => remove(s.id) },
    ];
  };
  if (!list.length) return <EmptyState icon="images-outline" title={empty} body={d.edit ? "按右下角的＋上傳。" : undefined} />;
  return (
    <>
      {list.length > 6 ? <Field kind="search" value={q} onChange={setQ} placeholder={`找 ${list.length} 張裡的日期、活動、圖上的字`} /> : null}
      {shown.length ? (
        <CardGrid min={ratio === 1 ? 108 : 150} gap={ratio === 1 ? 6 : 12}>
          {shown.map((x, i) => (
            <Press key={x.id} squeeze="row" label={`放大：${shots[i]!.title}`} onPress={() => zoom(i)} style={{ gap: sp(4) }}>
              <View style={{ borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: c.border }}>
                <Img {...fromPic(x.pic)} w={wide} ratio={ratio} />
                {x.video ? (
                  <View style={{ position: "absolute", right: 6, bottom: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.55)", padding: 5 }}>
                    <Icon name="play" size={14} color="white" />
                  </View>
                ) : null}
              </View>
              {ratio !== 1 && x.on ? (
                <Text variant="callout" tone="muted" center>
                  {dayText(x.on)}
                </Text>
              ) : null}
            </Press>
          ))}
        </CardGrid>
      ) : (
        <EmptyState compact icon="search-outline" title={`找不到「${words.join(" ")}」`} body="換一個詞，或把字清掉看全部。" />
      )}
      {open !== null && shots.length ? <PhotoViewer shots={shots} start={open} onClose={() => setOpen(null)} more={d.edit ? more : undefined} /> : null}
      {fix ? <EditPhoto photo={fix} url={url} onClose={() => setFix(null)} /> : null}
    </>
  );
}
