/** 什麼時候響：晚上不打擾的時間、每天早上的那一次提醒。上面一條二十四格，改了馬上看得到。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, Stepper, SwitchRow, Text } from "@kit/ui";
import type { NoticeRules } from "@shared/talk.ts";
import { hourSay } from "../schedule-remind/say.ts";
import { Cols } from "../setting/cols.tsx";
import { type HourCell, hourCells } from "./say.ts";

export default function Hours({ v, set }: { v: NoticeRules; set: (x: Partial<NoticeRules>) => void }) {
  const always = v.quietFrom === v.quietTo;
  return (
    <Cols
      left={
        <FormBlock title="晚上不打擾" hint="不響的時候收到的，早上合成一則補送。聊天訊息不在這裡：有人傳訊息一律馬上響。">
          <Strip cells={hourCells(v)} />
          <Stepper label="一般的通知，幾點以後不響" hint="設成「白天才響」的那幾種" value={v.quietFrom} min={0} max={23} say={hourSay} onChange={(quietFrom) => set({ quietFrom })} />
          <Stepper label="重要的通知，幾點以後不響" hint="設成「馬上響」的那幾種" value={v.nightFrom} min={0} max={23} say={hourSay} onChange={(nightFrom) => set({ nightFrom })} />
          <Stepper label="早上幾點開始響" value={v.quietTo} min={0} max={23} say={hourSay} onChange={(quietTo) => set({ quietTo })} />
          {always ? (
            <Text variant="callout" tone="danger">
              開始和結束是同一個時間：現在整天都會響。
            </Text>
          ) : null}
        </FormBlock>
      }
      right={
        <FormBlock title="每天早上的提醒" hint="一天只有這一次：還沒處理的待辦、設成「每天早上合成一封」的信。">
          <Stepper label="每天幾點" value={v.digestHour} min={6} max={20} say={(h) => `${hourSay(h)}半`} onChange={(digestHour) => set({ digestHour })} />
          <SwitchRow icon="checkbox-outline" label="提醒還沒處理的待辦" sub="放超過一天沒處理的，提醒負責的人一次" value={v.todo} onChange={(todo) => set({ todo })} />
        </FormBlock>
      }
    />
  );
}
const WORD: Record<HourCell, string> = { all: "都會響", ring: "只有重要的會響", none: "都不響" };
function Strip({ cells }: { cells: HourCell[] }) {
  const { c, sp, sz } = useTheme();
  const ink: Record<HourCell, string> = { all: c.accent, ring: c.accentSoft, none: c.surfaceMuted };
  const line: Record<HourCell, string> = { all: c.accent, ring: c.accent, none: c.border };
  return (
    <View style={{ gap: sp(6) }}>
      <View role="img" aria-label={`一天二十四小時：${(["all", "ring", "none"] as const).map((k) => `${WORD[k]}的有 ${cells.filter((x) => x === k).length} 小時`).join("、")}`} style={{ flexDirection: "row", gap: 2 }}>
        {cells.map((x, i) => (
          <View key={i} style={{ flex: 1, height: sz(26), borderRadius: 4, borderWidth: 1, borderColor: line[x], backgroundColor: ink[x] }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {["0 點", "6 點", "12 點", "18 點", "24 點"].map((t) => (
          <Text key={t} variant="tiny" tone="muted">
            {t}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: sp(14), rowGap: sp(4) }}>
        {(["all", "ring", "none"] as const).map((k) => (
          <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
            <View style={{ width: sz(14), height: sz(14), borderRadius: 4, borderWidth: 1, borderColor: line[k], backgroundColor: ink[k] }} />
            <Text variant="caption">{WORD[k]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
