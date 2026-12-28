/** 挑要聽的：正在播的、聽到一半的、最新的、我的收藏。點一下馬上聽，按 ＋ 排到後面。 */
import { View } from "react-native";
import type { Heard, ListenMore } from "@shared/watch/listen.ts";
import type { MyLists } from "@shared/walk/list.ts";
import { TileLine } from "@kit/content";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, IconButton, List, ListRow, Section, SkeletonRows } from "@kit/ui";
import { playing } from "../player/store.ts";
import { hear, hearCourse, hearFrom, later } from "./queue.ts";
import { darkSay } from "./start.ts";

/** picked＝挑好了（面板可以收起來）。 */
export function Picks({ picked }: { picked?: () => void }) {
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<ListenMore>("/listen/more", { fresh: 120 });
  const go = (act: () => void) => () => {
    act();
    picked?.();
  };
  if (!data) return fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={5} />;
  const rows = (items: Heard[]) => (
    <List
      items={items}
      keyOf={(h) => h.tile.id}
      rowHeight={96}
      render={(h) => (
        <TileLine tile={h.tile} href="" onPress={go(() => hear([h]))} progress={h.pct / 100} note={darkSay(h)} quiet={!h.dark} action={<IconButton icon="add-circle-outline" label={`把「${h.tile.title}」排到後面`} onPress={() => later([h], h.tile.title)} />} />
      )}
    />
  );
  return (
    <View style={{ gap: sp(18) }}>
      <Watching picked={go} />
      {data.resume.length ? (
        <Section title="聽到一半的" icon="time-outline" count={data.resume.length}>
          {rows(data.resume)}
        </Section>
      ) : null}
      <Lists picked={go} />
      {data.fresh.length ? (
        <Section title="最新的" icon="headset-outline">
          {rows(data.fresh)}
        </Section>
      ) : null}
      <Button label="去找課" sub="課程頁每一堂右邊的 ⋮ 都可以加到聽課清單" icon="search" variant="secondary" href="/find" />
    </View>
  );
}

/** 正在看影片：一按就變成只聽聲音，從同一秒接下去。 */
function Watching({ picked }: { picked: (act: () => void) => () => void }) {
  const info = playing.use((n) => (n.on && !n.track?.listen ? (n.track?.info ?? null) : null));
  if (!info) return null;
  return <Button label="把正在看的改成只聽聲音" sub={info.title} icon="headset-outline" fullWidth onPress={picked(() => void hearCourse(info.course, info.lesson))} />;
}

/** 收藏的一份清單整份拿來聽。 */
function Lists({ picked }: { picked: (act: () => void) => () => void }) {
  const member = useSession().state === "member";
  const { data } = useApi<MyLists>(member ? "/lists" : null);
  const some = (data?.items ?? []).filter((x) => x.count);
  if (!some.length) return null;
  return (
    <Section title="我的收藏" icon="ph-bookmark-simple-bold" count={some.length}>
      {some.map((x) => (
        <ListRow key={x.id} title={x.title} subtitle={`${x.count} 個內容，整份從頭聽`} icon="play-circle-outline" onPress={picked(() => void hearFrom({ list: x.id }))} />
      ))}
    </Section>
  );
}
