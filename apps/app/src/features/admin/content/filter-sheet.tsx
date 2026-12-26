/** 篩選：狀態、誰能看、分類、品牌、系列、中心。選了馬上生效。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, LoadingRow, SegmentTabs, Select, Text } from "@kit/ui";
import { LIB_STATE, LIB_WHO, type LibState, type LibWho } from "@shared/library.ts";
import { useOptions } from "./look.ts";

export type Filter = { state?: LibState; who?: LibWho; cat?: string; brand?: string; series?: string; unit?: string };
export default function FilterSheet({ now, onChange, onClose }: { now: Filter; onChange: (f: Filter) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const opt = useOptions();
  const put = (k: keyof Filter, v: string | undefined) => {
    const { [k]: _, ...rest } = now;
    onChange(v ? { ...rest, [k]: v } : rest);
  };
  const pick = (k: "cat" | "brand" | "series" | "unit", label: string, options: { key: string; label: string }[]) => (
    <Select label={label} value={now[k] ?? null} options={options} placeholder="全部" onChange={(v) => put(k, v)} onClear={() => put(k, undefined)} />
  );
  return (
    <BottomSheet title="篩選" right={Object.keys(now).length ? <Button variant="ghost" size="small" label="全部清掉" onPress={() => onChange({})} /> : null} onClose={onClose}>
      {opt ? (
        <View style={{ gap: sp(16) }}>
          <View style={{ gap: sp(6) }}>
            <Text variant="callout" bold>
              狀態
            </Text>
            <SegmentTabs options={[{ key: "", label: "全部" }, ...Object.entries(LIB_STATE).map(([key, label]) => ({ key, label }))]} value={now.state ?? ""} onChange={(v) => put("state", v)} />
          </View>
          <Select label="誰能看" value={now.who ?? null} options={LIB_WHO} placeholder="全部" onChange={(v) => put("who", v)} onClear={() => put("who", undefined)} />
          {pick("cat", "分類", opt.cats.map((x) => ({ key: x, label: x })))}
          {pick("brand", "品牌", opt.brands.map((b) => ({ key: b.id, label: b.name })))}
          {pick("series", "系列", opt.series.map((s) => ({ key: s.id, label: s.title || s.name })))}
          {pick("unit", "中心", opt.units.map((u) => ({ key: u.id, label: u.name })))}
        </View>
      ) : (
        <LoadingRow />
      )}
    </BottomSheet>
  );
}
