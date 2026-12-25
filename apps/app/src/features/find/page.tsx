/** 找課：上面一個框找全站，下面分色的標題列。網址 ?q= 可以分享；?head= 展開那一列；?by=&value= 依類別；?tab=people 人物。 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Activity, useEffect, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { refresh } from "@kit/data";
import { Field, IconButton, lazyPart, Screen } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { PICK_KINDS, type PickKind } from "@shared/walk/find.ts";
import { useAgain } from "@/shell/again.ts";
import { Bell } from "@/shell/tab-right.tsx";
import { Browse, headOf } from "./browse.tsx";
import { keepTyped, lastTyped } from "./memory.ts";
import { Results } from "./results.tsx";
import { Talk } from "./talk.tsx";

const PickSheet = lazyPart(() => import("./pick-sheet"));
const PickPage = lazyPart(() => import("./pick-page"));
const PeoplePage = lazyPart(() => import("./people-page"));

export default function FindPage() {
  const { tab, by, value } = useLocalSearchParams<{ tab?: string; by?: string; value?: string }>();
  const over = tab === "people" ? <PeoplePage /> : by && by in PICK_KINDS && value ? <PickPage kind={by as PickKind} value={value} /> : null;
  // 蓋在上面的時候，底下的找課頁留著：按返回會停在剛剛那個位置。
  return (
    <>
      <Activity mode={over ? "hidden" : "visible"}>
        <Find />
      </Activity>
      {over}
    </>
  );
}
/** 打字停一下才找，一個字一個字打不會一直閃。 */
function useSlow(q: string): string {
  const [v, setV] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setV(q), q ? 260 : 0);
    return () => clearTimeout(t);
  }, [q]);
  return v;
}
function Find() {
  const p = useLocalSearchParams<{ q?: string; head?: string }>();
  const router = useRouter();
  const [q, setQ] = useState(() => {
    if (p.q) keepTyped(p.q);
    return lastTyped(15);
  });
  const [pick, setPick] = useState(false);
  const box = useRef<ScrollViewInstance>(null);
  const slow = useSlow(q).trim();
  const top = () => box.current?.scrollTo({ y: 0, animated: false });
  const type = (v: string) => {
    setQ(v);
    keepTyped(v);
    top();
  };
  const [heard, setHeard] = useState("");
  const voice = useVoice({ quick: true, onText: setHeard, onEnd: type });
  const talk = () => {
    setHeard("");
    top();
    voice.toggle();
  };
  // 網址跟著搜尋的字：重新整理、分享出去都是同一個結果。
  useEffect(() => router.setParams({ q: slow || undefined }), [slow, router]);
  // 離開太久再回來：重新開始，不要還停在很久以前找的字。
  useEffect(() => setQ((had) => (had && !lastTyped(15) ? "" : had)), []);
  useAgain("find", () => (q ? type("") : box.current?.scrollTo({ y: 0, animated: true })));
  return (
    <Screen root title="找課" right={<Bell />} width="wide" scrollRef={box} onRefresh={() => refresh("/find", "/search")} top={<Field kind="search" value={q} onChange={type} placeholder="找課程、老師、中心…" max={60} right={<IconButton icon="mic" label="用說的" onPress={talk} />} />}>
      {voice.on ? (
        <Talk text={heard} onDone={voice.toggle} onCancel={voice.cancel} />
      ) : slow ? (
        <Results q={slow} onWord={type} />
      ) : (
        <Browse head={headOf(p.head)} onWord={type} onPick={() => setPick(true)} onTalk={talk} />
      )}
      {pick ? <PickSheet onClose={() => setPick(false)} /> : null}
    </Screen>
  );
}
