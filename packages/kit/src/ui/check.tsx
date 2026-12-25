/** 勾選（整列都可以按）。可以選好幾個用它；二選一的開關用 Switch。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { minTouch } from "../theme/tokens.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function Check({ label, sub, value, onChange, disabled, why }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; /** 灰色不能勾的原因。 */ why?: string }) {
  const { c, sz, sp } = useTheme();
  const off = disabled || !!why;
  return (
    <Press role="checkbox" aria-checked={value} squeeze="row" disabled={off} onPress={() => onChange(!value)} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(minTouch), opacity: off ? 0.5 : 1 }}>
      <View style={{ width: sz(26), height: sz(26), borderRadius: 7, borderWidth: 2, borderColor: value ? c.accent : c.textMuted, backgroundColor: value ? c.accent : c.surface, alignItems: "center", justifyContent: "center" }}>{value ? <Icon name="checkmark" size={20} color={c.textOnAccent} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {why || sub ? (
          <Text variant="caption" tone="muted">
            {why ?? sub}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
