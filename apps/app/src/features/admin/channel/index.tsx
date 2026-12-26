/** 後台「Line雲端頻道」：動態牆先看到什麼。四個大方向用拉的，右邊（手機在下面）馬上看得到排起來長怎樣；細的數字收在最下面。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, Fold, FormBlock, Slider, Stepper, Text } from "@kit/ui";
import type { ChannelTune } from "@shared/locker.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { Order } from "./order.tsx";
import { DIALS, type Fine, FINE, MIX, PRESETS, presetOf } from "./say.ts";

const TOP = 10;
type Set = (x: Partial<ChannelTune>) => void;
export default function ChannelAdminPage() {
  return (
    <SettingPage<ChannelTune> code="channel" path="/admin/channel">
      {(v, set, live) => (
        <Cols
          left={
            <>
              <Dials v={v} set={set} />
              <FormBlock title="不要太單調">
                <Lines list={MIX} v={v} set={set} />
              </FormBlock>
              <Fold title="怎麼看出他喜歡什麼" sub="平常不用動">
                <Lines list={FINE} v={v} set={set} />
              </Fold>
            </>
          }
          right={<Order v={v} live={live} />}
        />
      )}
    </SettingPage>
  );
}
function Dials({ v, set }: { v: ChannelTune; set: Set }) {
  const { sp } = useTheme();
  return (
    <FormBlock title="先看到什麼" hint="拉得越右邊，那一種越往前面排。拉到最左邊就是不管它。">
      <Chips options={PRESETS} value={presetOf(v)} onChange={(k) => set(PRESETS.find((p) => p.key === k)!.set)} />
      {DIALS.map((d) => (
        <View key={d.key} style={{ gap: sp(2), paddingVertical: sp(4) }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(8) }}>
            <Text bold>{d.label}</Text>
            <Text variant="callout" bold tone="accent">
              {v[d.key] || "不管"}
            </Text>
          </View>
          <Slider label={d.label} valueText={String(v[d.key])} step={0.05} value={v[d.key] / TOP} onChange={(x) => set({ [d.key]: Math.round(x * TOP * 2) / 2 })} />
          <Text variant="caption" tone="muted">
            {d.say(v)}
          </Text>
        </View>
      ))}
    </FormBlock>
  );
}
function Lines({ list, v, set }: { list: Fine[]; v: ChannelTune; set: Set }) {
  return (
    <View>
      {list.map((f) => (
        <Stepper key={f.key} label={f.label} hint={f.hint} value={v[f.key]} min={f.min} max={f.max} step={f.step} unit={f.unit} say={f.say} onChange={(n) => set({ [f.key]: n })} />
      ))}
    </View>
  );
}
