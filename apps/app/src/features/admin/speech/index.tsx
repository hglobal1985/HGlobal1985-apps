/** 逐字稿：AI 轉文字、拿聲音兩條各做到哪裡，額度還剩多少，每一支的狀態；先做哪一些、停下來、再試都按了就生效。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { SpeechBoard, SpeechGroup, SpeechRow } from "@shared/speech.ts";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { PullCard } from "../yt-audio/pull.tsx";
import { Groups } from "./groups.tsx";
import { Now, Running, Used } from "./now.tsx";
import { again, BASE, type What } from "./part.ts";
import { type Only, Rows } from "./rows.tsx";

const OneSheet = lazyPart(() => import("./one-sheet"));
const GroupSheet = lazyPart(() => import("./group-sheet"));
const PaySheet = lazyPart(() => import("./pay-sheet"));
const TABS = [
  { key: "one", label: "每一支" },
  { key: "series", label: "系列" },
  { key: "course", label: "課程" },
  { key: "center", label: "中心" },
] as const;
type Tab = (typeof TABS)[number]["key"];
export type By = Exclude<Tab, "one">;

export default function SpeechPage() {
  const { sp } = useTheme();
  const { data: b, fail, loading, reload } = useApi<SpeechBoard>(BASE, { fresh: 0, poll: 15 });
  const [tab, setTab] = useState<Tab>("one");
  const [only, setOnly] = useState<Only | null>(null);
  const [one, setOne] = useState<SpeechRow | null>(null);
  const [group, setGroup] = useState<{ g: SpeechGroup; by: By } | null>(null);
  const [pay, setPay] = useState<What | null>(null);
  return (
    <AdminScreen code="speech" onRefresh={again}>
      {loading ? (
        <SkeletonRows />
      ) : !b ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <Cols
          left={
            <>
              <Now b={b} onPay={() => setPay({ all: true })} />
              <PullCard p={b.pull}>
                <Button fullWidth variant="ghost" label="看拿不到的、改次數" href="/admin/yt-audio" />
              </PullCard>
              <Used b={b} />
              {b.running.length ? <Running list={b.running} onOpen={setOne} /> : null}
            </>
          }
          right={
            <View style={{ gap: sp(12) }}>
              <SegmentTabs options={TABS.map((t) => ({ ...t }))} value={tab} onChange={(t) => (setTab(t), setOnly(null))} perRow={4} />
              {tab === "one" ? <Rows b={b} only={only} onAll={() => setOnly(null)} onOpen={setOne} /> : <Groups key={tab} by={tab} onOpen={(g) => setGroup({ g, by: tab })} />}
            </View>
          }
        />
      )}
      {one ? <OneSheet row={one} noPay={b?.paid.why || undefined} onPay={setPay} onClose={() => setOne(null)} /> : null}
      {group ? <GroupSheet {...group} noPay={b?.paid.why || undefined} onPay={setPay} onEach={() => (setTab("one"), setOnly({ by: group.by, id: group.g.id, title: group.g.title }))} onClose={() => setGroup(null)} /> : null}
      {pay ? <PaySheet what={pay} b={b} onClose={() => setPay(null)} /> : null}
    </AdminScreen>
  );
}
