/** AI 挑封面：總覽（每一支影片的幾張候選，點了就指定）、做到哪裡、怎麼挑的設定。 */
import { useState } from "react";
import { View } from "react-native";
import { refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Check, Field, FormBlock, SegmentTabs, Stepper } from "@kit/ui";
import { COVER_MARK_KEYS, COVER_MARKS, type CoverAiBoard, type CoverAiRules } from "@shared/cover-ai.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { All } from "./all.tsx";
import { Now } from "./now.tsx";
import { BASE, LIST } from "./part.ts";

export default function CoverAi() {
  const { sp } = useTheme();
  const { data: b, reload } = useApi<CoverAiBoard>(BASE, { fresh: 0, poll: 20 });
  const [tab, setTab] = useState<"all" | "now" | "set">("all");
  return (
    <SettingPage<CoverAiRules> code="cover-ai" onRefresh={() => Promise.all([reload(), refresh(LIST)])}>
      {(v, set, live) => (
        <View style={{ gap: sp(14) }}>
          <SegmentTabs options={[{ key: "all", label: "總覽" }, { key: "now", label: "進度" }, { key: "set", label: "怎麼挑" }]} value={tab} onChange={(k) => setTab(k as typeof tab)} />
          {tab === "all" ? <All on={live.on} /> : tab === "now" ? <Now b={b} on={live.on} onDone={reload} /> : <Rules v={v} set={set} />}
        </View>
      )}
    </SettingPage>
  );
}
function Rules({ v, set }: { v: CoverAiRules; set: (patch: Partial<CoverAiRules>) => void }) {
  const total = COVER_MARK_KEYS.reduce((n, k) => n + v.weights[k], 0);
  return (
    <Cols
      left={
        <>
          <FormBlock title="自動挑哪些">
            <Check label="新的課程影片" sub="新加的、換過影片或起訖時間的" value={v.lessons} onChange={(lessons) => set({ lessons })} />
            <Check label="新存進雲端檔案的影片" sub="100 MB 以內的" value={v.files} onChange={(files) => set({ files })} />
            <Stepper label="一次挑幾支" value={v.perRun} min={1} max={20} unit="支" hint="每 10 分鐘挑一次" onChange={(perRun) => set({ perRun })} />
            <Stepper label="一天最多" value={v.daily} min={10} max={2000} step={10} unit="支" onChange={(daily) => set({ daily })} />
            <Stepper label="一次最多跑" value={v.minutes} min={1} max={8} unit="分鐘" onChange={(minutes) => set({ minutes })} />
          </FormBlock>
          <FormBlock title="抽畫面">
            <Stepper label="一支影片抽" value={v.samples} min={4} max={16} unit="格" hint="檔案影片最多 6 格" onChange={(samples) => set({ samples })} />
            <Stepper label="頭尾各跳過" value={v.edge} min={0} max={20} unit="%" hint="避開片頭、片尾" onChange={(edge) => set({ edge })} />
            <Stepper label="給 AI 看" value={v.look} min={1} max={8} unit="格" hint="先用免費的方法排名，前幾格才給 AI 看；越多越花額度" onChange={(look) => set({ look })} />
            <Check label="先看人在哪裡" sub="後腦勺、被切掉一半的先扣分" value={v.person} onChange={(person) => set({ person })} />
          </FormBlock>
        </>
      }
      right={
        <>
          <FormBlock title="AI 看重什麼" hint={`數字越大越重要，現在加起來 ${total}`}>
            {COVER_MARK_KEYS.map((k) => (
              <Stepper key={k} label={COVER_MARKS[k].label} hint={COVER_MARKS[k].hint} value={v.weights[k]} min={0} max={50} step={5} onChange={(n) => set({ weights: { ...v.weights, [k]: n } })} />
            ))}
          </FormBlock>
          <FormBlock title="另外交代 AI">
            <Field label="交代的話" value={v.extra} onChange={(extra) => set({ extra })} multiline rows={3} max={300} placeholder="例如：盡量選台上的人在笑的畫面" />
          </FormBlock>
        </>
      }
    />
  );
}
