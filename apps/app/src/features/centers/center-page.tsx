/** 中心頁：照片輪播、課表、活動海報、重播、附件、相簿。總部多一個「交通方式」。
 * 往上滑只有照片會走，名稱、數字、分類一直貼在上面（杜杜龍 2026-12-30）。
 * 上方工具列的＋新增現在這一個分頁的東西；右下角不放按鈕，不可以擋到內容（杜杜龍 2026-12-30）。 */
import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { TitleBlock } from "@kit/content";
import { useLayout, useRoom, useTheme } from "@kit/theme";
import { ErrorView, lazyPart, Loading, Screen, SegmentTabs, Stick } from "@kit/ui";
import { headFacts } from "@shared/title-block.ts";
import type { CenterPage as Page } from "@shared/walk/center.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { FollowButton } from "../find/follow.tsx";
import { AddButton } from "../lists/add.tsx";
import { ShareButton } from "../share/share-button.tsx";
import { toTop } from "../social/talk/scroll-to";
import { albumHref, CenterAlbum, put } from "./album.tsx";
import { Covers } from "./covers.tsx";
import { CenterLessonsTab } from "./lessons.tsx";
import { PlaceCard } from "./place.tsx";
import { Schedule } from "./schedule.tsx";
import { SendingBar } from "../albums/sending.tsx";
import { addPhotos, photosUrl } from "./upload.ts";

const AddFile = lazyPart(() => import("./add-file"));
const AddReplay = lazyPart(() => import("../studio/add-sheet"));
const EditPlace = lazyPart(() => import("./edit-place"));

/** 換分頁時捲回這一塊的最前面。 */
const BODY = "center-body";

export default function CenterPage({ id }: ShortProps) {
  const url = `/centers/${id}`;
  const { data: d, fail, reload } = useApi<Page>(url);
  const { sp } = useTheme();
  const { gutter, large } = useLayout();
  const room = useRoom("wide");
  // 分享出去的「某一本相簿」：網址帶著是哪一頁、哪一本。
  const q = useLocalSearchParams<{ tab?: string; book?: string }>();
  const [tab, setTab] = useStay<string | null>("tab", q.tab ?? null);
  const [book, setBook] = useStay<string | null>("book", q.book ?? null);
  /** 按了＋、正在開哪一頁的新增視窗。 */
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => void api("POST", "/view", { kind: "center", id }).catch(() => undefined), [id]);
  if (!d)
    return (
      <Screen title="中心" up="/find?head=centers">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
      </Screen>
    );
  const now = d.tabs.find((t) => t.key === tab)?.key ?? d.tabs[0]?.key;
  /** 傳到哪裡：打開一本相簿時，直接放進去。 */
  const open = d.albums?.find((a) => a.id === book && (a.use ?? "album") === now) ?? null;
  const inBook = open?.id ?? null;
  const plus = (label: string, onPress: () => void) => ({ label, onPress });
  const sheet = () => setAdding(now ?? null);
  const send = () => void (now === "edm" ? addPhotos(url, "edm", undefined, inBook) : addPhotos(url, "cover", d.clip, inBook));
  const cardOf = new Map([...d.photos, ...d.posters].map((p) => [p.id, p]));
  const add =
    now === "schedule" && d.edit ? plus("上傳或換每月課表", sheet)
    : now === "way" && d.edit ? plus("新增或修改地址和停車場", sheet)
    : (now === "edm" || now === "album") && d.edit ? plus(now === "edm" ? "上傳和整理活動海報" : "上傳和整理中心的照片", sheet)
    : now === "edm" && d.add ? plus("上傳活動海報", send)
    : now === "replay" && d.replay ? plus("新增重播影片", sheet)
    : now === "files" && d.add ? plus("新增附件", sheet)
    : now === "album" && d.add ? plus("上傳中心的照片或短片", send)
    : undefined;
  const added = () => setAdding(null);
  // 中心頁的收藏、分享在上面的工具列（杜杜龍 2026-12-29）；別的頁照舊在名稱下面。
  const tools = (
    <>
      <AddButton bar what={{ kind: "center", id: d.id }} title={d.name} />
      <ShareButton title={open ? `${d.name}・${open.title}` : d.name} url={open ? albumHref(d, open) : d.path} />
    </>
  );
  return (
    <Screen title={open?.title ?? "教育中心"} pageTitle={d.name} up="/find?head=centers" width="wide" onRefresh={reload} add={add} right={tools}>
      <View style={large ? { borderRadius: 18, overflow: "hidden" } : { marginHorizontal: -gutter, marginTop: -sp(14) }}>
        <Covers d={d} w={large ? room : room + gutter * 2} ratio={large ? 16 / 9 : 2.4}
          more={(s) => {
            const p = d.edit ? cardOf.get(s.id) : undefined;
            return p && !("course" in p && p.course) ? [{ label: p.must ? "取消必播" : "指定必播", icon: p.must ? "ph-push-pin-slash" : "ph-push-pin", onPress: () => void put(url, "PUT", "/photos/many", { ids: [p.id], must: !p.must }) }, { label: "不放封面", icon: "eye-off-outline", onPress: () => void put(url, "PUT", "/photos/many", { ids: [p.id], off: true }) }] : [];
          }}
        />
      </View>
      <Stick edge={gutter} gap={8}>
        <TitleBlock title={d.name} facts={headFacts({ materials: d.n.lessons, posters: d.n.posters, views: d.views, viewWord: "點閱", fans: d.follow.n })} side={<FollowButton kind="center" id={d.id} follow={d.follow} path={url} />} />
        {d.tabs.length > 1 ? (
          <SegmentTabs
            value={now!}
            onChange={(k) => {
              setTab(k);
              toTop(BODY);
            }}
            perRow={5}
            options={d.tabs.map((t) => ({ key: t.key as string, label: t.label }))}
          />
        ) : null}
      </Stick>
      <View id={BODY} style={{ gap: sp(14) }}>
        {now === "schedule" ? <Schedule d={d} url={url} adding={adding === "schedule"} onAdded={added} /> : null}
        {now === "way" ? <PlaceCard d={d} url={url} /> : null}
        {adding === "way" ? <EditPlace d={d} url={url} onClose={added} /> : null}
        {adding === "replay" && d.replay ? <AddReplay center={{ id: d.id, create: d.replay.create }} onClose={added} /> : null}
        {adding === "files" ? <AddFile url={url} onClose={added} /> : null}
        {(d.edit || d.add) && (now === "edm" || now === "album") ? <SendingBar to={photosUrl(url, now === "edm" ? "edm" : "cover", inBook)} /> : null}
        {now === "replay" || now === "files" ? <CenterLessonsTab key={now} id={d.id} kind={now} own={now === "files" ? d.files : undefined} /> : null}
        {now === "edm" || now === "album" ? <CenterAlbum key={now} d={d} url={url} use={now === "edm" ? "edm" : "cover"} book={book} onBook={setBook} plus={adding === now} onPlus={(on) => setAdding(on ? now : null)} onUpload={send} /> : null}
      </View>
    </Screen>
  );
}
