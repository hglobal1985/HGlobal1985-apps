/** 找課：上面一個框找全站，下面一區一格的抽屜。網址 ?q= 可以分享；?head= 展開那一區；?by=&value= 依類別；?tab=people 人物。 */
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { Activity, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { ScrollViewInstance } from "react-native";
import { refresh } from "@kit/data";
import { go } from "@kit/layers";
import { Field, IconButton, lazyPart, Screen } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { PICK_KINDS, type PickKind } from "@shared/walk/find.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { Bell } from "@/shell/tab-right.tsx";
import { still } from "@/shell/still.ts";
import { Browse, headOf } from "./browse.tsx";
import { comeFind, keepTyped, lastTyped, leaveFind, shutHeads, typed } from "./memory.ts";
import { Results } from "./results.tsx";
import { Talk } from "./talk.tsx";

const PickSheet = lazyPart(() => import("./pick-sheet"));
const PickPage = lazyPart(() => import("./pick-page"));
const PeoplePage = lazyPart(() => import("./people-page"));

export default still(function FindPage() {
  const p = useLocalSearchParams<{ tab?: string; by?: string; value?: string; q?: string }>();
  const over = p.tab === "people" ? <PeoplePage /> : p.by && p.by in PICK_KINDS && p.value ? <PickPage kind={p.by as PickKind} value={p.value} /> : null;
  const box = useRef<ScrollViewInstance>(null);
  const [q, setQ] = useState(() => {
    if (p.q) keepTyped(p.q);
    return lastTyped();
  });
  const type = (v: string) => {
    setQ(v);
    keepTyped(v);
    box.current?.scrollTo({ y: 0, animated: false });
  };
  useAway("find", !!over || !!q);
  useAgain("find", () => (over ? go("/find", "replace") : q ? type("") : (shutHeads(), box.current?.scrollTo({ y: 0, animated: true }))));
  // 人在這一頁（沒有被人物、依類別那兩頁蓋住）。
  const here = useIsFocused() && !over;
  useLayoutEffect(() => {
    if (!here) return;
    if (comeFind()) box.current?.scrollTo({ y: 0, animated: false });
    return leaveFind;
  }, [here]);
  // 蓋在上面的時候，底下的找課頁留著：按返回馬上就有畫面。
  return (
    <>
      <Activity mode={over ? "hidden" : "visible"}>
        <Find q={q} type={type} box={box} here={here} />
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
function Find({ q, type, box, here }: { here: boolean; q: string; type: (v: string) => void; box: RefObject<ScrollViewInstance | null> }) {
  const { head } = useLocalSearchParams<{ head?: string }>();
  const router = useRouter();
  const [pick, setPick] = useState(false);
  const slow = useSlow(q).trim();
  const [heard, setHeard] = useState("");
  const voice = useVoice({ quick: true, onText: setHeard, onEnd: type });
  const talk = () => {
    setHeard("");
    box.current?.scrollTo({ y: 0, animated: false });
    voice.toggle();
  };
  // 網址跟著搜尋的字：重新整理、分享出去都是同一個結果。
  useEffect(() => router.setParams({ q: slow || undefined }), [slow, router]);
  // 離開太久再回來：重新開始，不要還停在很久以前找的字。
  const reset = useRef(type);
  useEffect(() => {
    reset.current = type;
  }, [type]);
  useEffect(() => {
    if (typed.q && !lastTyped()) reset.current("");
  }, []);
  return (
    <Screen root title="找課" right={<Bell />} width="wide" scrollRef={box} onRefresh={() => refresh("/find", "/search")} top={<Field kind="search" value={q} onChange={type} placeholder="找課程、老師、中心…" max={60} right={<IconButton icon="mic" label="用說的" onPress={talk} />} />}>
      {voice.on ? (
        <Talk text={heard} onDone={voice.toggle} onCancel={voice.cancel} />
      ) : slow ? (
        <Results q={slow} onWord={type} />
      ) : (
        <Browse head={headOf(head)} here={here} page={box} onJump={() => router.setParams({ head: undefined })} onWord={type} onPick={() => setPick(true)} onTalk={talk} />
      )}
      {pick ? <PickSheet onClose={() => setPick(false)} /> : null}
    </Screen>
  );
}
