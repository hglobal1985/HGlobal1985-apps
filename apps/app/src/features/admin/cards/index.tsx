/** 課程卡的標記和順序：左上角、右上角的小標寫什麼，系列和品牌照什麼順序排。 */
import { useState } from "react";
import { View } from "react-native";
import { Cover } from "@kit/content";
import { useTheme } from "@kit/theme";
import { CardGrid, Field, FormBlock, SegmentTabs, SwitchRow, Text } from "@kit/ui";
import { RIBBON_MAX, type RibbonKey, type Ribbons } from "@shared/settings/ribbons.ts";
import { badCards, type CardsDoc } from "@shared/walk/find.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { Orders } from "./orders.tsx";

const TABS = [{ key: "marks", label: "標記" }, { key: "order", label: "順序" }] as const;
const SAY: Record<RibbonKey, { label: string; sub: string }> = {
  soon: { label: "還沒開始", sub: "右上角。{n} 會換成還有幾天；明天、今天會直接寫「明天」「今天」" },
  now: { label: "正在進行", sub: "右上角。活動開始到結束的那幾天" },
  over: { label: "已經結束", sub: "右上角，灰色。活動日期過了以後" },
  done: { label: "全部看完", sub: "左上角，綠色。這張卡的教材都看完的人才看得到" },
};
const KEYS = Object.keys(SAY) as RibbonKey[];

export default function CardsAdmin() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("marks");
  return (
    <SettingPage<CardsDoc> code="cards" path="/admin/cards" why={(v) => badCards(v) || undefined}>
      {(v, set) => (
        <>
          <SegmentTabs options={TABS} value={tab} onChange={setTab} />
          {tab === "marks" ? <Marks v={v.ribbons} onChange={(ribbons) => set({ ribbons })} /> : <Orders list={v.tiles.list} onChange={(list) => set({ tiles: { list } })} />}
        </>
      )}
    </SettingPage>
  );
}
function Marks({ v, onChange }: { v: Ribbons; onChange: (v: Ribbons) => void }) {
  const { sp } = useTheme();
  const put = (k: RibbonKey, patch: Partial<Ribbons[RibbonKey]>) => onChange({ ...v, [k]: { ...v[k], ...patch } });
  return (
    <Cols
      left={
        <FormBlock title="會員看到的樣子">
          <CardGrid min={140} max={2} gap={10}>
            {KEYS.map((k) => (
              <Sample key={k} k={k} v={v} />
            ))}
          </CardGrid>
        </FormBlock>
      }
      right={
        <FormBlock title="四種標記" hint={`每一個最多 ${RIBBON_MAX} 個字。`}>
          {KEYS.map((k) => (
            <View key={k} style={{ gap: sp(6), paddingVertical: sp(4) }}>
              <SwitchRow label={SAY[k].label} sub={SAY[k].sub} value={v[k].on} onChange={(on) => put(k, { on })} />
              <Field value={v[k].text} max={RIBBON_MAX} disabled={!v[k].on} onChange={(text) => put(k, { text })} />
            </View>
          ))}
        </FormBlock>
      }
    />
  );
}
function Sample({ k, v }: { k: RibbonKey; v: Ribbons }) {
  const { sp } = useTheme();
  const when = k !== "done" && v[k].on ? { label: v[k].text.replace("{n}", "12"), over: k === "over" } : null;
  return (
    <View style={{ gap: sp(4) }}>
      <Cover pic={null} title="示範課程" tint="sage" w={160} when={when} progress={k === "done" ? 1 : 0} doneMark={v.done} />
      <Text variant="caption" tone="muted" center>
        {v[k].on ? SAY[k].label : `${SAY[k].label}：不顯示`}
      </Text>
    </View>
  );
}
