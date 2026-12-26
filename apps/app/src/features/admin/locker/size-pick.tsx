/** 填容量：打數字、選 MB／GB／TB，或「不限」。旁邊寫用滿要多少錢。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, Field, SegmentTabs, Text } from "@kit/ui";
import { fullCost, joinGb, type SizeUnit, splitGb, UNITS } from "./say.ts";

/** gb：0＝不限、null＝還沒填好。 */
export function SizePick({ gb, onChange, label = "多大" }: { gb: number | null; onChange: (gb: number | null) => void; label?: string }) {
  const { sp } = useTheme();
  const first = splitGb(gb || 10);
  const [text, setText] = useState(String(first.n));
  const [unit, setUnit] = useState<SizeUnit>(first.unit);
  const free = gb === 0;
  const set = (t: string, u: SizeUnit) => {
    setText(t);
    setUnit(u);
    onChange(joinGb(t, u));
  };
  return (
    <View style={{ gap: sp(10) }}>
      <SegmentTabs perRow={2} options={[{ key: "size", label: "給一個上限" }, { key: "free", label: "不限" }]} value={free ? "free" : "size"} onChange={(k) => onChange(k === "free" ? 0 : joinGb(text, unit))} />
      {free ? null : (
        <>
          <Field kind="number" label={label} value={text} onChange={(t) => set(t, unit)} error={gb === null ? "請填大於 0 的數字" : null} />
          <Chips options={UNITS} value={unit} onChange={(u) => set(text, u)} />
          {gb ? (
            <Text variant="callout" tone="muted">
              {fullCost(gb)}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}
