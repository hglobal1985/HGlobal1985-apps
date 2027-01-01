/** 系列頁：這個系列的每一門課。活動用直式海報、教材卡用橫的；可以換成列表。 */
import { useEffect, useState } from "react";
import { api, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { Cover, CourseLine, CourseTile, PageHead, useHeadRatio } from "@kit/content";
import { useSession } from "@kit/session";
import { portraitColumns, tileColumns, useRoom } from "@kit/theme";
import { EmptyState, ErrorView, List, Loading, LoginPrompt, Screen, SegmentTabs } from "@kit/ui";
import type { ArtReel } from "@shared/walk/center.ts";
import type { SeriesPage as Page } from "@shared/walk/find.ts";
import { factsOf } from "@shared/watch/steps.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { PhotoViewer } from "../albums/wall.tsx";
import { Reel } from "../centers/reel.tsx";
import { AddButton } from "../lists/add.tsx";
import { EditKey } from "../share/edit-key.tsx";
import { ShareButton } from "../share/share-button.tsx";
import { FollowButton } from "./follow.tsx";
import { type Look, useLook } from "./look-pick.ts";

export default function SeriesPage({ id }: ShortProps) {
  const url = `/series/${id}`;
  const { viewer } = useSession();
  const { data: d, fail, reload } = useApi<Page>(url);
  const ratio = useHeadRatio();
  const [look, setLook] = useLook<Look>("series", "grid");
  // 只有一門課的系列直接進那門課，少按一下；換掉這一頁，按返回才不會又彈回來。
  const only = d && !d.edit && d.courses.length === 1 ? d.courses[0]!.path : null;
  useEffect(() => {
    if (only) go(only, "replace");
  }, [only]);
  useEffect(() => void api("POST", "/view", { kind: "series", id }).catch(() => undefined), [id]);
  if (!d || only)
    return (
      <Screen title={d?.title ?? "系列"} up="/find">
        {!fail ? <Loading /> : fail.code === "closed" && !viewer ? <LoginPrompt title="登入以後才看得到這個系列" /> : <ErrorView fail={fail} onRetry={reload} />}
      </Screen>
    );
  // 活動（有日期）放直式海報，一列比較多張；整理好的教材卡放橫的。
  const posters = d.courses.filter((x) => x.kind === "course").length * 2 > d.courses.length;
  return (
    <Screen title="系列" pageTitle={d.title} up="/find" width="wide" onRefresh={reload} right={<><AddButton bar what={{ kind: "series", id: d.id }} title={d.title} /><ShareButton title={d.title} url={d.path} /></>}>
      <PageHead
        cover={d.reel ? <Posters reel={d.reel} title={d.title} ratio={ratio} /> : <Cover pic={d.pic} title={d.title} w={460} ratio={ratio} eager />}
        corner={d.edit ? <EditKey label="編輯這個系列" href={`/admin/series/${d.id}`} /> : null}
        title={d.title}
        host={d.host}
        facts={factsOf({ card: d, views: d.views, follow: d.follow })}
        side={<FollowButton kind="series" id={d.id} follow={d.follow} path={url} />}
      />
      <SegmentTabs value={look} onChange={setLook} options={[{ key: "grid", label: "縮圖", icon: "grid-outline" }, { key: "rows", label: "列表", icon: "list-outline" }]} />
      {look === "rows" ? (
        <List items={d.courses} keyOf={(x) => x.id} rowHeight={84} empty={<EmptyState title="這個系列還沒有課程" />} render={(x) => <CourseLine plain card={x} action={<AddButton what={{ kind: "course", id: x.id }} title={x.title} />} />} />
      ) : (
        <Grid d={d} posters={posters} />
      )}
    </Screen>
  );
}
/** 海報有好幾張的系列：封面一起輪播，點了放大看。 */
function Posters({ reel, title, ratio }: { reel: ArtReel; title: string; ratio: number }) {
  const room = useRoom();
  const [at, setAt] = useState<number | null>(null);
  const list = reel.shots.filter((x) => x.path);
  return (
    <>
      <Reel {...reel} lead w={Math.min(460, room)} ratio={ratio} label={`${title}的海報`} onPress={setAt} />
      {at === null ? null : <PhotoViewer shots={list.map((x) => ({ id: x.id, src: x.pic.src, title: x.title, path: x.path }))} start={Math.max(0, list.findIndex((x) => x.id === reel.shots[at]?.id))} onClose={() => setAt(null)} />}
    </>
  );
}
function Grid({ d, posters }: { d: Page; posters: boolean }) {
  const room = useRoom();
  const cols = posters ? portraitColumns(room) : tileColumns(room);
  return <List items={d.courses} keyOf={(x) => x.id} columns={cols} gap={12} rowHeight={posters ? 210 : 176} empty={<EmptyState title="這個系列還沒有課程" />} render={(x) => <CourseTile plain card={x} title={posters ? x.row : undefined} width={posters ? 130 : 220} ratio={posters ? 3 / 4 : 16 / 9} />} />;
}
