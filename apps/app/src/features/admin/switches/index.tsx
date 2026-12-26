/** 開關和數字：新功能先開給自己、沒問題再開給全部的人；還沒有自己一頁的全站數字也放在這裡。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, SegmentTabs, Stepper, SwitchRow, Text } from "@kit/ui";
import { FLAG_KEYS, type FlagKey, type FlagMode } from "@shared/flags.ts";
import { badSwitches, FLAG_MODES, FLAG_SAY, NUM_ROWS, type NumRow, sayNum, saySwitches, type SwitchDoc } from "@shared/switches.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

type P = { v: SwitchDoc; set: (patch: Partial<SwitchDoc>) => void };

export default function Switches() {
  return (
    <SettingPage<SwitchDoc> code="switches" path="/admin/switches" note={(v, live) => saySwitches(live, v)} why={(v) => badSwitches(v) || undefined}>
      {(v, set) => (
        <Cols
          left={<Flags v={v} set={set} />}
          right={
            <>
              <Nums v={v} set={set} part="learn" />
              <Nums v={v} set={set} part="downloads" />
            </>
          }
        />
      )}
    </SettingPage>
  );
}
function Flags({ v, set }: P) {
  const { sp } = useTheme();
  const put = (k: FlagKey, mode: FlagMode) => set({ flags: { ...v.flags, [k]: mode } });
  return (
    <FormBlock title="功能開關" hint="還想先試的功能先開給自己，沒問題再開給全部的人；不好用隨時關掉。">
      {FLAG_KEYS.map((k) => {
        const { label, desc, mine } = FLAG_SAY[k];
        return mine ? (
          <SwitchRow key={k} label={label} sub={desc} value={v.flags[k] !== "off"} onChange={(on) => put(k, on ? "all" : "off")} />
        ) : (
          <View key={k} style={{ gap: sp(6), paddingVertical: sp(6) }}>
            <Text bold>{label}</Text>
            <Text variant="caption" tone="muted">
              {desc}
            </Text>
            <SegmentTabs options={FLAG_MODES} value={v.flags[k]} onChange={(m) => put(k, m)} />
          </View>
        );
      })}
    </FormBlock>
  );
}
function Nums<K extends keyof typeof NUM_ROWS>({ v, set, part }: P & { part: K }) {
  const { sp } = useTheme();
  const { title, rows } = NUM_ROWS[part];
  const now = v[part] as Record<string, number>;
  return (
    <FormBlock title={title}>
      <View style={{ gap: sp(16) }}>
        {(Object.entries(rows) as [string, NumRow][]).map(([k, r]) => {
          const per = r.per ?? 1;
          return (
            <Stepper
              key={k} label={r.label} hint={r.hint} min={r.min} max={r.max} step={r.step} unit={r.unit}
              value={Math.round(now[k]! / per)} say={(n) => sayNum(r, n * per)} onChange={(n) => set({ [part]: { ...now, [k]: n * per } })}
            />
          );
        })}
      </View>
    </FormBlock>
  );
}
