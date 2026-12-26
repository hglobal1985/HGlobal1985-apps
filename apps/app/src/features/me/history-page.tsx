/** 學習紀錄（/me/history）：學習中、已看完，一支影片一列，按了從上次停的地方繼續。 */
import { useLocalSearchParams } from "expo-router";
import { TileLine } from "@kit/content";
import { api, refresh, useMore, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { Button, EmptyState, ErrorView, List, LoginPrompt, Menu, Screen, SegmentTabs, SkeletonRows, undoBar } from "@kit/ui";
import type { HistoryItem, MeHistory } from "@shared/walk/me.ts";

type Tab = "open" | "done";
/** 拿掉一門課、又看了幾支以後，這幾頁的數字都要跟著變。 */
const TOUCHED = ["/me/history", "/me", "/home"];
export default function HistoryPage() {
  const { viewer, state } = useSession();
  const asked = useLocalSearchParams<{ tab?: string }>().tab;
  const [tab, setTab] = useStay<Tab>("history:tab", asked === "done" ? "done" : "open");
  const { items, first, more, loading, fail, reload } = useMore<HistoryItem, MeHistory>(viewer ? withQuery("/me/history", { tab }) : null);
  const drop = async (course: string) => {
    const path = `/courses/${course}/hide`;
    await api("POST", path);
    await refresh(...TOUCHED);
    undoBar("已經從「學習中」拿掉", () => api("POST", path, { on: false }).then(() => refresh(...TOUCHED)));
  };
  return (
    <Screen title="學習紀錄" up="/me" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後會記得你看到哪裡" body="換手機、換電腦，都能從上次停的地方繼續。" />
      ) : (
        <>
          <SegmentTabs<Tab>
            options={[
              { key: "open", label: "學習中", count: first?.open },
              { key: "done", label: "已看完", count: first?.done },
            ]}
            value={tab}
            onChange={setTab}
          />
          {fail && !first ? (
            <ErrorView fail={fail} onRetry={reload} />
          ) : loading || !first ? (
            <SkeletonRows count={6} picture />
          ) : (
            <List
              items={items}
              keyOf={(x) => x.tile.id}
              rowHeight={96}
              more={more}
              render={(x) => (
                <TileLine
                  tile={x.tile}
                  kind={false}
                  note={tab === "open" ? `進度 ${x.pct}%` : undefined}
                  progress={tab === "open" ? x.pct / 100 : 1}
                  action={tab === "open" ? <Menu label="更多" items={[{ label: "從「學習中」拿掉", sub: "這門課的影片都收起來；之後再看會自己回來", icon: "eye-off-outline", onPress: () => void drop(x.course) }]} /> : undefined}
                />
              )}
              empty={
                <EmptyState
                  icon="play-circle-outline"
                  title={tab === "open" ? "沒有看到一半的影片" : "還沒有看完的影片"}
                  body={tab === "open" ? "開始看一支，下次就能從停下來的地方繼續。" : "看完的影片會收在這裡，隨時可以再看一次。"}
                  action={<Button variant="secondary" label="去找課" href="/find" />}
                />
              }
            />
          )}
        </>
      )}
    </Screen>
  );
}
