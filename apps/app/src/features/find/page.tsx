/**
 * 找課：上面一個框找全站，下面左邊十區、右邊一條。網址 ?q= 可以分享；?in=series:編號 在原地打開那一格；?head= 跳到那一區；
 * ?by=&value= 依類別；?tab=people 人物。
 */
import { useIsFocused, useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { Activity, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go, useLayer } from "@kit/layers";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { Field, IconButton, lazyPart, Pane, Press, Icon, Screen, Text } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { PICK_KINDS, type FindPage as Page, type PickKind } from "@shared/walk/find.ts";
import type { SearchPage } from "@shared/walk/search.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { Bell } from "@/shell/tab-right.tsx";
import { still } from "@/shell/still.ts";
import { HotWords, type Way } from "./hot.tsx";
import { headOf } from "./looks.ts";
import { keepTyped, lastTyped, type Opened, typed } from "./memory.ts";
import { Menu } from "./menu.tsx";
import { searchUrl } from "./results.tsx";
import { Talk } from "./talk.tsx";
import { useOpened } from "./use-opened.ts";

const PickSheet = lazyPart(() => import("./pick-sheet"));
const PickPage = lazyPart(() => import("./pick-page"));
const PeoplePage = lazyPart(() => import("./people-page"));

export default still(function FindPage() {
  const p = useLocalSearchParams<{ tab?: string; by?: string; value?: string; q?: string }>();
  const over = p.tab === "people" ? <PeoplePage /> : p.by && p.by in PICK_KINDS && p.value ? <PickPage kind={p.by as PickKind} value={p.value} /> : null;
  const hand = useRef<{ top: () => void; draw: () => void }>(null);
  const [q, setQ] = useState(() => {
    if (p.q) keepTyped(p.q);
    return lastTyped();
  });
  const type = useCallback((v: string) => {
    setQ(v);
    keepTyped(v);
  }, []);
  const { opened, shut } = useOpened();
  // 人物、依類別蓋在找課上面，網址還是同一頁：手機的上一頁先回到找課，不會直接離開。
  const router = useRouter();
  const here = usePathname() === "/find";
  const uncover = useCallback(() => router.setParams({ tab: undefined, by: undefined, value: undefined }), [router]);
  useLayer(!!over && here, uncover, { inside: true });
  useAway("find", !!over || !!q || !!opened);
  useAgain("find", () => (over ? go("/find", "replace") : q ? type("") : opened ? shut() : hand.current?.top()));
  // 蓋在上面的時候，底下的找課頁留著：按返回馬上就有畫面。
  return (
    <>
      <Activity mode={over ? "hidden" : "visible"}>
        <Find q={q} type={type} opened={opened} onShut={shut} hand={hand} />
      </Activity>
      {over}
    </>
  );
});
/** 打字停一下才找，一個字一個字打不會一直閃。 */
function useSlow(q: string): string {
  const [v, setV] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setV(q), q ? 260 : 0);
    return () => clearTimeout(t);
  }, [q]);
  return v;
}
function Find({ q, type, opened, onShut, hand }: { q: string; type: (v: string) => void; opened: Opened | null; onShut: () => void; hand: { current: { top: () => void; draw: () => void } | null } }) {
  const { head } = useLocalSearchParams<{ head?: string }>();
  const router = useRouter();
  const { simple, big } = useTheme();
  const { width } = useLayout();
  const here = useIsFocused();
  const [pick, setPick] = useState(false);
  const slow = useSlow(q).trim();
  const [heard, setHeard] = useState("");
  const voice = useVoice({ quick: true, onText: setHeard, onEnd: type });
  const { toggle } = voice;
  const page = useApi<Page>("/find");
  const found = useApi<SearchPage>(slow ? searchUrl(slow) : null, { keep: true, fresh: 900 });
  // 點進搜尋框、還沒打字：先給大家常找的字。離開時等一下再收，才按得到。
  const [asking, setAsking] = useState(false);
  const late = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ask = (on: boolean) => {
    clearTimeout(late.current);
    if (on) setAsking(true);
    else late.current = setTimeout(() => setAsking(false), 220);
  };
  useEffect(() => () => clearTimeout(late.current), []);
  const talk = useCallback(() => {
    setHeard("");
    toggle();
  }, [toggle]);
  const { data } = page;
  useEffect(() => {
    if (data) typed.minutes = data.minutes;
  }, [data]);
  // 網址跟著搜尋的字：重新整理、分享出去都是同一個結果。
  useEffect(() => {
    if (here) router.setParams({ q: slow || undefined });
  }, [slow, router, here]);
  // 離開太久再回來：重新開始，不要還停在很久以前找的字。
  const reset = useRef(type);
  useEffect(() => {
    reset.current = type;
  }, [type]);
  useEffect(() => {
    if (typed.q && !lastTyped()) reset.current("");
  }, []);
  const jumped = useCallback(() => router.setParams({ head: undefined }), [router]);
  const openPick = useCallback(() => setPick(true), []);
  const draw = useCallback(() => hand.current?.draw(), [hand]);
  // 上面放不下的（簡單畫面收起來的、搜尋框裡的）最下面都再放一次。
  const ways = useMemo<Way[]>(() => [{ icon: "mic", title: "用說的", onPress: talk }, { icon: "ph-funnel-fill", title: "依類別", onPress: openPick }, { icon: "ph-users-three-fill", title: "找人物", href: "/find?tab=people" }, { icon: "ph-gift-fill", title: "幫我挑一個", onPress: draw }], [talk, openPick, draw]);
  return (
    <Screen
      root
      fill
      title="找課"
      width="wide"
      right={
        <>
          {simple ? null : <TopWay way={ways[1]!} />}
          <TopWay way={ways[2]!} />
          <Bell />
        </>
      }
      top={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Field kind="search" value={q} onChange={type} onFocus={() => ask(true)} onBlur={() => ask(false)} placeholder={big || width < 350 ? "找課程、老師" : "找課程、老師、中心…"} max={60} right={<IconButton icon="mic" label="用說的" onPress={talk} />} />
          </View>
          {simple ? null : <IconButton icon="ph-gift-fill" label="幫我挑一個" size={28} onPress={draw} />}
        </View>
      }
    >
      <Menu page={page} q={slow} found={found} opened={opened} onShut={onShut} jump={headOf(head)} onJumped={jumped} onWord={type} ways={ways} typing={asking} hand={hand} />
      {voice.on ? (
        <Cover>
          <Pane>
            <View style={{ padding: 16 }}>
              <Talk text={heard} onDone={voice.toggle} onCancel={voice.cancel} />
            </View>
          </Pane>
        </Cover>
      ) : asking && !q && data?.tags.length ? (
        <Hot tags={data.tags} onWord={type} />
      ) : null}
      {pick ? <PickSheet onClose={() => setPick(false)} /> : null}
    </Screen>
  );
}
const Cover = ({ children }: { children: ReactNode }) => {
  const { c } = useTheme();
  return <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 5, backgroundColor: c.background }}>{children}</View>;
};
/** 從搜尋框下面垂下來的一塊：不擋住下面，按別的地方就收起來。 */
function Hot({ tags, onWord }: { tags: readonly string[]; onWord: (q: string) => void }) {
  const { c, sp } = useTheme();
  const l = useLayout();
  return (
    <View {...({ dataSet: { in: "fade" } } as object)} style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, paddingHorizontal: l.gutter, paddingTop: sp(4), paddingBottom: sp(14), backgroundColor: c.bar, boxShadow: shadow.float, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 }}>
      <HotWords tags={tags} onWord={onWord} />
    </View>
  );
}
/** 標題那一列右邊：依類別、找人物。字放很大、螢幕很窄時只留圖示。 */
function TopWay({ way: w }: { way: Way }) {
  const { c, sz, sp, big } = useTheme();
  const { width } = useLayout();
  if (big || width < 350) return <IconButton icon={w.icon} label={w.title} href={w.href} onPress={w.onPress} color={c.accentText} />;
  return (
    <Press href={w.href} onPress={w.onPress} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(48), paddingHorizontal: sp(7) }}>
      <Icon name={w.icon} size={21} color={c.accentText} />
      <Text variant="callout" bold tone="accent">
        {w.title}
      </Text>
    </Press>
  );
}
