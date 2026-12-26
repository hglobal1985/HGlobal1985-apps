/** 系列頁：這個系列的每一門課。活動用直式海報、教材卡用橫的；可以換成列表。 */
import { useEffect } from "react";
import { api, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { amountText, Cover, CourseLine, CourseTile, minutesText, PageHead, useHeadRatio } from "@kit/content";
import { useSession } from "@kit/session";
import { portraitColumns, tileColumns, useRoom } from "@kit/theme";
import { Button, EmptyState, ErrorView, List, Loading, LoginPrompt, Screen, SegmentTabs, shareIcon, shareLink, TopBarButton } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { SeriesPage as Page } from "@shared/walk/find.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { AddButton } from "../lists/add.tsx";
import { FollowButton } from "./follow.tsx";
import { useLook } from "./look-pick.ts";

export default function SeriesPage({ id }: ShortProps) {
  const url = `/series/${id}`;
  const { viewer } = useSession();
  const { data: d, fail, reload } = useApi<Page>(url);
  const ratio = useHeadRatio();
  const [look, setLook] = useLook("series");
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
    <Screen title={d.title} up="/find" width="wide" onRefresh={reload} right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => shareLink({ title: d.title, url: d.path })} />}>
      <PageHead
        cover={<Cover pic={d.pic} title={d.title} w={460} ratio={ratio} eager />}
        title={d.title}
        lines={[[`${d.courses.length} 門課程`, amountText(d.lessons, 0)].filter(Boolean).join("・"), [d.minutes ? `共 ${minutesText(d.minutes)}` : "", d.views ? `${count(d.views)} 次點閱` : ""].filter(Boolean).join("・"), d.host && `主辦：${d.host}`]}
        actions={
          <>
            <AddButton what={{ kind: "series", id: d.id }} title={d.title} />
            <FollowButton kind="series" id={d.id} follow={d.follow} path={url} />
            {d.edit ? <Button size="small" variant="secondary" icon="create-outline" label="編輯系列" href={`/admin/series/${d.id}`} /> : null}
          </>
        }
      />
      <SegmentTabs value={look} onChange={setLook} options={[{ key: "grid", label: "縮圖", icon: "grid-outline" }, { key: "rows", label: "列表", icon: "list-outline" }]} />
      {look === "rows" ? (
        <List items={d.courses} keyOf={(x) => x.id} rowHeight={84} empty={<EmptyState title="這個系列還沒有課程" />} render={(x) => <CourseLine card={x} action={<AddButton what={{ kind: "course", id: x.id }} title={x.title} />} />} />
      ) : (
        <Grid d={d} posters={posters} />
      )}
    </Screen>
  );
}
function Grid({ d, posters }: { d: Page; posters: boolean }) {
  const room = useRoom();
  const cols = posters ? portraitColumns(room) : tileColumns(room);
  return <List items={d.courses} keyOf={(x) => x.id} columns={cols} gap={12} rowHeight={posters ? 210 : 176} empty={<EmptyState title="這個系列還沒有課程" />} render={(x) => <CourseTile card={x} brief={posters} title={posters ? x.row : undefined} width={posters ? 130 : 220} ratio={posters ? 3 / 4 : 16 / 9} />} />;
}
