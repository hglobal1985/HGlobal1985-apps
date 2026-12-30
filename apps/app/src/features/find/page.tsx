/**
 * 找課：上面一個框找全站（左邊外面是「依類別」、右邊外面是「幫我挑一個」）；下面左邊是分區、右邊一條。網址 ?q= 可以分享；?in=series:編號 在原地打開那一格；?head= 跳到那一區；
 * ?by=&value= 依類別，或一整區的「全部」；?tab=people 寰宇明星的全部。
 */
import { useIsFocused, useLocalSearchParams, usePathname, useRouter } from "expo-router";
import { Activity, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go, useLayer } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Field, IconButton, lazyPart, Pane, Screen } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { type FindPage as Page, isPickKind } from "@shared/walk/find.ts";
import type { SearchPage } from "@shared/walk/search.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { still } from "@/shell/still.ts";
import { headOf } from "./looks.ts";
import { keepTyped, lastTyped, type Opened, typed } from "./memory.ts";
import { Menu } from "./menu.tsx";
import { searchUrl } from "./results.tsx";
import { Talk } from "./talk.tsx";
import { useOpened } from "./use-opened.ts";

const PickSheet = lazyPart(() => import("./pick-sheet"));
const PickPage = lazyPart(() => import("./pick-page"));
const HeadPage = lazyPart(() => import("./head-page"));
const PeoplePage = lazyPart(() => import("./people-page"));

export default still(function FindPage() {
  const p = useLocalSearchParams<{ tab?: string; by?: string; value?: string; q?: string }>();
  const whole = p.by === "head" ? headOf(p.value) : undefined;
  const over = p.tab === "people" ? <PeoplePage /> : whole ? <HeadPage key={whole} head={whole} /> : isPickKind(p.by) && p.value ? <PickPage key={`${p.by}:${p.value}`} kind={p.by} value={p.value} /> : null;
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
  const { c, fs } = useTheme();
  const { width, large } = useLayout();
  const here = useIsFocused();
  // 搜尋框那一列大約放得下幾個字：手機窄、字又放很大時，少放一點字，打字的地方才夠寬。
  const words = width / fs(16);
  const [pick, setPick] = useState(false);
  const slow = useSlow(q).trim();
  const [heard, setHeard] = useState("");
  const voice = useVoice({ quick: true, onText: setHeard, onEnd: type });
  const { toggle } = voice;
  const page = useApi<Page>("/find");
  const found = useApi<SearchPage>(slow ? searchUrl(slow) : null, { keep: true, fresh: 900 });
  // 鍵盤開著：版面先不要跟著變矮。離開搜尋框時等一下，鍵盤收好了才算。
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
  return (
    <Screen
      root
      fill
      title="找課"
      width="wide"
      top={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginLeft: -8, marginRight: -8 }}>
            <IconButton fixed={!large} icon="ph-funnel-fill" label="依類別" size={26} color={c.accentText} onPress={openPick} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Field kind="search" icon={words < 13 ? null : undefined} value={q} onChange={type} onFocus={() => ask(true)} onBlur={() => ask(false)} placeholder={words < 22 ? "找課程" : words < 26 ? "找課程、老師" : "找課程、老師、中心…"} max={60} right={<IconButton fixed={words < 13} icon="mic" label="用說的" onPress={talk} />} />
            </View>
            <IconButton fixed={!large} icon="ph-gift-fill" label="幫我挑一個" size={26} color={c.accentText} onPress={draw} />
          </View>
      }
    >
      <Menu page={page} q={slow} found={found} opened={opened} onShut={onShut} jump={headOf(head)} onJumped={jumped} onWord={type} typing={asking} hand={hand} />
      {voice.on ? (
        <Cover>
          <Pane>
            <View style={{ padding: 16 }}>
              <Talk text={heard} onDone={voice.toggle} onCancel={voice.cancel} />
            </View>
          </Pane>
        </Cover>
      ) : null}
      {pick ? <PickSheet onClose={() => setPick(false)} /> : null}
    </Screen>
  );
}
const Cover = ({ children }: { children: ReactNode }) => {
  const { c } = useTheme();
  return <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 5, backgroundColor: c.background }}>{children}</View>;
};
