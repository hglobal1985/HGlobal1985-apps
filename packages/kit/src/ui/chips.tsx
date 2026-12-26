/** 一排可以點的標籤（篩選、單選）。放不下會換行；要固定一列左右滑，給 scroll。 */
import { ScrollView, View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type ChipOption<T extends string> = { key: T; label: string; icon?: IconName; count?: number; off?: boolean };
type Common<T extends string> = { options: readonly ChipOption<T>[]; label?: string; scroll?: boolean };
export type ChipsProps<T extends string> = Common<T> & ({ value: T | null; onChange: (key: T) => void; many?: undefined } | { many: readonly T[]; onMany: (keys: T[]) => void });

export function Chips<T extends string>(props: ChipsProps<T>) {
  const { options, label, scroll } = props;
  const { c, sz, sp } = useTheme();
  const isMany = props.many !== undefined;
  const has = (k: T) => (isMany ? props.many!.includes(k) : props.value === k);
  const pick = (k: T) => (isMany ? props.onMany(props.many!.includes(k) ? props.many!.filter((x) => x !== k) : [...props.many!, k]) : props.onChange(k));
  const items = options.map((o) => {
    const on = has(o.key);
    return (
      <Press
        key={o.key}
        role={isMany ? "checkbox" : "radio"}
        aria-checked={on}
        disabled={o.off}
        onPress={() => pick(o.key)}
        style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: sz(42), paddingHorizontal: sp(14), borderRadius: 14, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface, opacity: o.off ? 0.45 : 1 }}
      >
        {o.icon ? <Icon name={o.icon} size={18} color={on ? c.textOnAccent : c.textMuted} /> : null}
        <Text variant="callout" bold lines={1} style={{ color: on ? c.textOnAccent : c.text }}>
          {o.label}
        </Text>
        {o.count ? <CountPill count={o.count} small /> : null}
      </Press>
    );
  });
  return (
    <View style={{ gap: sp(6) }} role={isMany ? "group" : "radiogroup"} aria-label={label}>
      {label ? (
        <Text variant="callout" bold>
          {label}
        </Text>
      ) : null}
      {scroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sp(8) }}>
          {items}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>{items}</View>
      )}
    </View>
  );
}
