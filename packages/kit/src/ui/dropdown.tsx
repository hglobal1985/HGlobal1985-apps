/** 原地展開的下拉（選項短、12 個以內）。選項多、每個有說明的用 Select。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon } from "./icon";
import { Popover, useAnchor } from "./popover.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type DropdownOption<T extends string> = { key: T; label: string; why?: string };
export function Dropdown<T extends string>({ label, value, options, onChange, placeholder = "請選擇", disabled, compact }: { label?: string; value: T | null; options: readonly DropdownOption<T>[]; onChange: (key: T) => void; placeholder?: string; disabled?: boolean; /** 小一號（放在標題列、表格裡）。 */ compact?: boolean }) {
  const { c, look, sz, sp } = useTheme();
  const { ref, anchor, open, close } = useAnchor();
  const now = options.find((o) => o.key === value);
  return (
    <View style={{ gap: sp(6), minWidth: 0 }}>
      {label ? (
        <Text variant="callout" bold>
          {label}
        </Text>
      ) : null}
      <View ref={ref} collapsable={false}>
        <Press
          label={`${label ? `${label}，` : ""}${now?.label ?? placeholder}`}
          aria-expanded={!!anchor}
          disabled={disabled}
          squeeze="row"
          onPress={anchor ? close : open}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(compact ? 38 : 50), paddingHorizontal: sp(compact ? 10 : 14), borderRadius: compact ? 10 : look.field.radius, borderWidth: 2, borderColor: anchor ? c.accent : c.accentText, backgroundColor: c.surface, opacity: disabled ? 0.5 : 1 }}
        >
          <Text variant={compact ? "callout" : "body"} lines={1} tone={now ? "default" : "muted"} style={{ flex: 1 }}>
            {now?.label ?? placeholder}
          </Text>
          <Icon name={anchor ? "chevron-up" : "chevron-down"} size={compact ? 16 : 20} color={c.textMuted} />
        </Press>
      </View>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} label={label}>
          {options.map((o) => (
            <Press
              key={o.key}
              role="option"
              aria-selected={o.key === value}
              disabled={!!o.why}
              squeeze="row"
              onPress={() => {
                close();
                onChange(o.key);
              }}
              style={{ minHeight: sz(46), justifyContent: "center", paddingHorizontal: sp(12), borderRadius: 10, backgroundColor: o.key === value ? c.accentSoft : undefined, opacity: o.why ? 0.5 : 1 }}
            >
              <Text bold={o.key === value}>{o.label}</Text>
              {o.why ? (
                <Text variant="caption" tone="muted">
                  {o.why}
                </Text>
              ) : null}
            </Press>
          ))}
        </Popover>
      ) : null}
    </View>
  );
}
