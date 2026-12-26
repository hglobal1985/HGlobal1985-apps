/**
 * 首頁：小樹、接著看、今天三件小事、快要開始的活動、新上架、分色的捷徑。資料一次拿齊，不會一塊一塊跳出來。
 * 開了「簡單畫面」：最上面多一顆大麥克風，金句、一起種樹、排行榜、還沒看完的、新上架收起來。
 */
import { useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { SkinPart, useSkin, warmParts, type HomeShelf, type TodayItem } from "@kit/skin";
import { useLayout, useTheme } from "@kit/theme";
import { CardRow, CourseTile, minutesText, TileLine } from "@kit/content";
import { Card, ErrorView, flashText, ListRow, LoginPrompt, Screen, Skeleton, type IconName } from "@kit/ui";
import { twHour } from "@shared/time.ts";
import type { HomePage as Page, HomeResume, HomeTask } from "@shared/walk/home.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { TabRight } from "@/shell/tab-right.tsx";
import { still } from "@/shell/still.ts";
import { useTopFirst } from "@/shell/top-first.ts";
import { NameCard } from "../me/name-card.tsx";
import { Grove, Heads, Quote, Steps, TreeSheet } from "./parts.tsx";
import { SayCard } from "./say-card.tsx";

const PATH = "/home";
/** 還沒打開首頁，手指碰到分頁就先準備好這幾塊。 */
export const warm = () => warmParts("home", "today", "continue");
/** 打開這件小事：有些「從這裡打開就算」，要先告訴伺服器。 */
function openTask(t: HomeTask): void {
  if (t.do === "link" || t.do === "homework") void api("POST", "/did", { what: `task:${t.id}` }).catch(() => undefined);
  go(t.href);
}
const itemOf = (t: HomeTask): TodayItem => ({
  key: t.id,
  icon: t.icon as IconName,
  title: t.title,
  sub: t.done ? "做到了" : t.n > 1 ? `還差 ${Math.max(1, t.n - t.now)} ${t.unit}` : "",
  done: t.done,
  onPress: () => openTask(t),
});
function leftText(r: HomeResume): string {
  const left = Math.ceil((r.tile.seconds - r.pos) / 60);
  return [r.tile.sub, r.tile.seconds && left > 0 ? `還剩 ${minutesText(left)}` : ""].filter(Boolean).join("・");
}

export default still(function HomePage() {
  const { state, viewer } = useSession();
  const { say, cheer } = useSkin();
  const { data, fail, loading, reload } = useApi<Page>(PATH);
  const [tree, setTree] = useState(false);
  const box = useRef<ScrollViewInstance>(null);
  const [far, setFar] = useState(false);
  useAway("home", far);
  useAgain("home", () => box.current?.scrollTo({ y: 0, animated: true }));

  const water = () => {
    cheer("water");
    void mutate<Page, { tree: Partial<Page["tree"]> }>(PATH, (d) => ({ ...d, tree: d.tree && { ...d.tree, watered: true, streak: d.tree.streak + (d.tree.week.at(-1) ? 0 : 1) } }), () => api("POST", "/home/water")).catch((e) => flashText(errorText(e), "bad"));
  };
  const hi = say.hello(twHour());
  return (
    <Screen root title={viewer ? `${hi}，${viewer.name}` : hi} subtitle={say.slogan} pageTitle="首頁" right={<TabRight />} width="wide" onRefresh={reload} scrollRef={box} onScroll={(y) => setFar(y > 600)}>
      {loading ? <Wait /> : !data ? <ErrorView fail={fail} onRetry={reload} /> : <Body d={data} guest={state === "guest"} onWater={water} onTree={() => setTree(true)} />}
      {tree && data?.tree ? <TreeSheet tree={data.tree} today={data.today} onClose={() => setTree(false)} /> : null}
    </Screen>
  );
});
function Body({ d, guest, onWater, onTree }: { d: Page; guest: boolean; onWater: () => void; onTree: () => void }) {
  const { sp, simple } = useTheme();
  const { viewer } = useSession();
  // 名片放在這一段的最後：一打開先看到的還是小樹和接著看，伺服器先畫好的那一份也不會跳。
  const card = viewer ? <NameCard who={viewer} /> : null;
  const all = useTopFirst(useLayout().size === "compact");
  const [first, ...more] = d.resume;
  const shelf = (key: string, title: string, icon: IconName, tint: string, href: string, children: HomeShelf["children"]): HomeShelf => ({ key, title, icon, tint, href, children });
  const cards = (list: Page["soon"]) => (
    <CardRow>
      {list.map((x) => (
        <CourseTile key={x.id} card={x} width={240} />
      ))}
    </CardRow>
  );
  const shelves = [
    ...(more.length && !simple ? [{ ...shelf("more", "還沒看完的", "ph-play-circle-fill", "green", "/me/history", more.slice(0, 3).map((r) => <TileLine key={r.tile.id} tile={r.tile} kind={false} progress={r.pct / 100} />)) }] : []),
    ...(d.soon.length ? [shelf("soon", "快要開始的活動", "ph-calendar-dots-fill", "red", "/find?head=courses", cards(d.soon))] : []),
    ...(d.fresh.length && !simple ? [shelf("fresh", "新上架", "ph-sparkle-fill", "green", "/find?head=courses", cards(d.fresh))] : []),
  ];
  return (
    <>
      {simple ? <SayCard /> : null}
      <SkinPart
        part="home"
        name={null}
        tree={d.tree}
        onWater={onWater}
        onTree={onTree}
        extra={
          guest ? (
            <Card>
              <LoginPrompt compact title="登入後，這裡有你的小樹" body="看課就會長大，也會記得你看到哪裡、今天可以做哪三件小事。" icon="hg-seedling" />
            </Card>
          ) : d.steps.length ? (
            <Steps steps={d.steps} />
          ) : null
        }
        now={first ? <SkinPart part="continue" title={first.tile.title} sub={leftText(first)} cover={first.tile.pic?.src ?? null} progress={first.pct / 100} href={first.tile.path} /> : null}
        today={<SkinPart part="today" items={d.tasks.map(itemOf)} />}
        more={
          !all ? null : simple ? card : (
            <>
              {d.quote ? <Quote text={d.quote} /> : null}
              {d.grove ? <Grove grove={d.grove} /> : null}
              {d.rank ? (
                <Card gap={0} style={{ paddingVertical: sp(4) }}>
                  <ListRow icon="ph-trophy-fill" title="排行榜" subtitle="看看這個星期誰最用功" href="/rank" />
                </Card>
              ) : null}
              {card}
            </>
          )
        }
        shelves={all ? shelves : []}
      />
      {all ? <Heads heads={d.heads} /> : null}
    </>
  );
}
const Wait = () => (
  <>
    <Skeleton height={150} radius={16} />
    <Skeleton height={270} radius={16} />
    <Skeleton height={210} radius={16} />
  </>
);
