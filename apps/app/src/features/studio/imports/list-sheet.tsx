/** 貼上一整份（播放清單、雲端資料夾）之後的設定：改了馬上算給他看，按「好了」回去再一起加。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, useSheetDismiss } from "@kit/ui";
import { SYNC_KINDS } from "@shared/imports.ts";
import { Tabs } from "../parts.tsx";
import type { ListPlan } from "./pour.ts";
import { Preview } from "./preview.tsx";
import { RuleForm, WhenForm } from "./rule-form.tsx";

export function ListSheet({ plan, here, onChange, onClose }: { plan: ListPlan; here: ReadonlyMap<string, string> | null; onChange: (p: ListPlan) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const [tab, setTab] = useState("pick");
  const { found } = plan;
  const { label, unit } = SYNC_KINDS[found.kind];
  return (
    <BottomSheet title={found.name || label} subtitle={`${label}・${found.items.length} ${unit}`} tall closeLabel={false} onClose={onClose} footer={<Done />}>
      <Tabs tabs={[{ key: "pick", label: "要加哪些" }, { key: "rule", label: "名稱、排序" }, { key: "when", label: "自動檢查" }]} value={tab} onChange={setTab} />
      <View style={{ gap: sp(20), paddingTop: sp(12) }}>
        {tab === "rule" ? <RuleForm kind={found.kind} rule={plan.rule} items={found.items} onChange={(rule) => onChange({ ...plan, rule })} /> : null}
        {tab === "when" ? <WhenForm every={plan.every} weekday={plan.weekday} onChange={(every, weekday) => onChange({ ...plan, every, weekday })} /> : null}
        {tab === "pick" ? <Preview plan={plan} here={here} onOff={(off) => onChange({ ...plan, off })} onRule={(rule) => onChange({ ...plan, rule })} /> : null}
      </View>
    </BottomSheet>
  );
}
function Done() {
  const close = useSheetDismiss();
  return <Button fullWidth label="好了" onPress={() => close()} />;
}
