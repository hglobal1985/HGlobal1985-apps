/** 加減數字：名稱在上，− 數字 ＋ 在下。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { IconButton } from "./icon-button.tsx";
import { Text } from "./text.tsx";

export function Stepper({ label, value, onChange, min = 0, max = 999, step = 1, unit = "", hint }: { label?: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; hint?: string }) {
  const { c, sp, sz } = useTheme();
  const go = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <View style={{ gap: sp(6) }}>
      {label ? (
        <Text variant="callout" bold>
          {label}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
        <IconButton icon="remove" label={`${label ?? ""}減少`} disabled={value <= min} onPress={() => go(-step)} color={c.accentText} />
        <Text variant="headline" center aria-live="polite" style={{ minWidth: sz(72) }}>
          {value}
          {unit}
        </Text>
        <IconButton icon="add" label={`${label ?? ""}增加`} disabled={value >= max} onPress={() => go(step)} color={c.accentText} />
      </View>
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
