/** 中心頁：封面照片輪播、課表、活動海報、重播、附件、相簿。總部多一個「交通方式」。
 * 每一個分頁右下角都有自己的＋，新增那一頁的東西（杜杜龍 2026-12-28）。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { PageHead, TextCover, useHeadRatio } from "@kit/content";
import { useTheme } from "@kit/theme";
import { ErrorView, Fab, fromPic, Img, lazyPart, Lightbox, Loading, Press, Screen, SegmentTabs, Slides, Text } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { CenterPage as Page } from "@shared/walk/center.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { FollowButton } from "../find/follow.tsx";
import { PhotoViewer } from "../albums/wall.tsx";
import { AddButton } from "../lists/add.tsx";
import { ShareButton } from "../share/share-button.tsx";
import { CenterLessonsTab } from "./lessons.tsx";
import { PlaceCard } from "./place.tsx";
import { albumPath, CenterAlbum, Posters } from "./posters.tsx";
import { Schedule } from "./schedule.tsx";
import { SendingBar } from "../albums/sending.tsx";
import { addPhotos, photosUrl } from "./upload.ts";

const AddFile = lazyPart(() => import("./add-file"));
const AddReplay = lazyPart(() => import("../studio/add-sheet"));
const EditPlace = lazyPart(() => import("./edit-place"));

/** 同一次打開 App，同一個中心都從同一張照片開始；不同次打開不一樣。 */
const DICE = Math.random();

export default function CenterPage({ id }: ShortProps) {
  const { sp } = useTheme();
  const url = `/centers/${id}`;
  const { data: d, fail, reload } = useApi<Page>(url);
  const [tab, setTab] = useStay<string | null>("tab", null);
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
  const plus = (label: string, say: string, on: () => void) => <Fab label={label} say={say} onPress={on} />;
  const sheet = () => setAdding(now ?? null);
  const fab =
    now === "schedule" && d.edit ? plus("課表", "上傳或換每月課表", sheet)
    : now === "way" && d.edit ? plus("地址停車", "新增或修改地址和停車場", sheet)
    : now === "edm" && d.add ? plus("海報", "上傳活動海報", () => void addPhotos(url, "edm"))
    : now === "replay" && d.replay ? plus("重播", "新增重播影片", sheet)
    : now === "files" && d.add ? plus("附件", "新增附件", sheet)
    : now === "album" && d.add ? plus("照片", "上傳中心的照片或短片", () => void addPhotos(url, "cover", d.clip))
    : undefined;
  const added = () => setAdding(null);
  return (
    <Screen title={d.name} up="/find?head=centers" width="wide" onRefresh={reload} right={<ShareButton title={d.name} url={d.path} />} fab={fab}>
      <PageHead cover={<Covers d={d} />} title={d.name}>
        <About d={d} url={url} />
      </PageHead>
      {d.tabs.length > 1 ? <SegmentTabs value={now!} onChange={setTab} perRow={5} options={d.tabs.map((t) => ({ key: t.key as string, label: t.label }))} /> : null}
      {now === "schedule" ? <Schedule d={d} url={url} adding={adding === "schedule"} onAdded={added} /> : null}
      {now === "way" ? <PlaceCard d={d} url={url} /> : null}
      {adding === "way" ? <EditPlace d={d} url={url} onClose={added} /> : null}
      {adding === "replay" && d.replay ? <AddReplay center={{ id: d.id, create: d.replay.create }} onClose={added} /> : null}
      {adding === "files" ? <AddFile url={url} onClose={added} /> : null}
      {(d.edit || d.add) && (now === "edm" || now === "album") ? <SendingBar to={photosUrl(url, now === "edm" ? "edm" : "cover")} /> : null}
      {now === "edm" ? <Posters d={d} url={url} /> : null}
      {now === "replay" || now === "files" ? <CenterLessonsTab key={now} id={d.id} kind={now} own={now === "files" ? d.files : undefined} /> : null}
      {now === "album" ? <CenterAlbum d={d} url={url} /> : null}
    </Screen>
  );
}
/** 同一排：左邊訂閱、中間教材和海報幾個與點閱次數、最右邊收藏（杜杜龍 2026-12-28）。字放很大時往下排，收藏還是靠右。 */
function About({ d, url }: { d: Page; url: string }) {
  const { sp } = useTheme();
  const has = [d.n.lessons ? `${d.n.lessons} 個教材` : "", d.n.posters ? `${d.n.posters} 張海報` : ""].filter(Boolean);
  const line = (t: string) => (
    <Text key={t} variant="callout" tone="muted">
      {t}
    </Text>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(10) }}>
      <FollowButton kind="center" id={d.id} follow={d.follow} path={url} />
      <View style={{ flexGrow: 1, flexBasis: 80, minWidth: 0 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: sp(10) }}>{has.map(line)}</View>
        {d.views ? line(`${count(d.views)} 次點閱`) : null}
      </View>
      <View style={{ marginLeft: "auto" }}>
        <AddButton what={{ kind: "center", id: d.id }} title={d.name} />
      </View>
    </View>
  );
}
/** 封面：好幾張自動輪播，點了放大；一張都沒有就用中心的名字。 */
function Covers({ d }: { d: Page }) {
  const ratio = useHeadRatio();
  const [zoom, setZoom] = useState<number | null>(null);
  const start = useMemo(() => Math.floor(DICE * d.covers.length), [d.covers.length]);
  if (!d.covers.length) return <Img src={null} ratio={ratio} w={460} fallback={<TextCover title={d.name} w={460} h={460 / ratio} />} />;
  return (
    <>
      <Slides
        count={d.covers.length}
        ratio={ratio}
        start={start}
        seconds={d.photoSec}
        label={`${d.name}的照片`}
        render={(i) => (
          <Press squeeze="none" label="放大看" onPress={() => setZoom(i)} style={{ flex: 1 }}>
            <Img {...fromPic(d.covers[i]!)} w={800} fill eager={i === start} />
          </Press>
        )}
      />
      {zoom === null ? null : d.photos.length === d.covers.length ? (
        <PhotoViewer shots={d.photos.map((x) => ({ id: x.id, src: x.pic.src, title: d.name, video: x.video, w: 800, path: `${albumPath(d, "cover")}/${x.id}` }))} start={zoom} album={albumPath(d, "cover")} onClose={() => setZoom(null)} />
      ) : (
        <Lightbox items={d.covers.map((p) => ({ url: p.src, w: 800 }))} start={zoom} onClose={() => setZoom(null)} />
      )}
    </>
  );
}
