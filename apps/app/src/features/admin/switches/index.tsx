/** 開關和數字：新功能先開給自己、沒問題再開給全部的人；還沒有自己一頁的全站數字也放在這裡。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, SegmentTabs, Select, Stepper, SwitchRow, Text } from "@kit/ui";
import { FLAG_KEYS, type FlagKey, type FlagMode } from "@shared/flags.ts";
import { downloadPicks } from "@shared/gate-download.ts";
import { badSwitches, DOWNLOAD_WHO, FLAG_MODES, FLAG_SAY, NUM_ROWS, type NumRow, sayNum, saySwitches, type SwitchDoc } from "@shared/switches.ts";
import { useOptions } from "../../studio/parts.tsx";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

type P = { v: SwitchDoc; set: (patch: Partial<SwitchDoc>) => void };

export default function Switches() {
  const ranks = useOptions()?.ranks ?? [];
  return (
    <SettingPage<SwitchDoc> code="switches" path="/admin/switches" note={(v, live) => saySwitches(live, v, ranks)} why={(v) => badSwitches(v) || undefined}>
      {(v, set) => (
        <Cols
          left={
            <>
              <Nums v={v} set={set} part="screen" />
              <Flags v={v} set={set} />
            </>
          }
          right={
            <>
              <Nums v={v} set={set} part="learn" />
              <Nums v={v} set={set} part="downloads">
                <Select label={DOWNLOAD_WHO} hint="沒有另外設定的檔案都照這個，每一門課可以自己改。沒有資格的人還是看得到「下載」，按了會說明原因；看得到課的人都可以直接打開來看。" value={v.downloads.who} options={downloadPicks(ranks)} onChange={(who) => set({ downloads: { ...v.downloads, who } })} />
              </Nums>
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
function Nums<K extends keyof typeof NUM_ROWS>({ v, set, part, children }: P & { part: K; children?: ReactNode }) {
  const { sp } = useTheme();
  const { title, rows } = NUM_ROWS[part];
  const now = v[part] as unknown as Record<string, number>;
  return (
    <FormBlock title={title}>
      <View style={{ gap: sp(16) }}>
        {children}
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
