/** 選日期：按了跳出月曆，年份可以直接選（生日不用一直按）。值是 "YYYY-MM-DD"，沒選是 null。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { Button } from "./button.tsx";
import { addMonths, dateLabel, monthCells, parts, today } from "./date-core.ts";
import { Dropdown } from "./dropdown.tsx";
import { Icon } from "./icon";
import { IconButton } from "./icon-button.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type DateSelectProps = { label: string; value: string | null; onChange: (v: string | null) => void; clearable?: boolean; min?: string; max?: string; placeholder?: string; hint?: string; disabled?: boolean; /** 還沒選過時，月曆先停在這一天的那個月（生日從四十年前開始找，不用一直往回翻）；給了就不放「今天」。 */ start?: string };
export function DateSelect({ label, value, onChange, clearable, min, max, placeholder = "選日期", hint, disabled, start }: DateSelectProps) {
  const { c, look, sz, sp } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: sp(6) }}>
      <Text variant="callout" bold>
        {label}
      </Text>
      <Press label={`${label}，${value ? dateLabel(value) : placeholder}`} squeeze="row" disabled={disabled} onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(50), paddingHorizontal: sp(14), borderRadius: look.field.radius, borderWidth: 1, borderColor: c.border, backgroundColor: look.field.kind === "fill" ? c.surfaceMuted : c.surface, opacity: disabled ? 0.5 : 1 }}>
        <Icon name="calendar-outline" size={22} color={c.accentText} />
        <Text tone={value ? "default" : "muted"} style={{ flex: 1 }}>
          {value ? dateLabel(value) : placeholder}
        </Text>
        <Icon name="chevron-down" size={20} color={c.textMuted} />
      </Press>
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
      {open ? (
        <BottomSheet title={label} onClose={() => setOpen(false)}>
          <Month value={value} onChange={onChange} clearable={clearable} min={min} max={max} start={start} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
function Month({ value, onChange, clearable, min = "1920-01-01", max = "2100-12-31", start }: Pick<DateSelectProps, "value" | "onChange" | "clearable" | "min" | "max" | "start">) {
  const { c, sz, sp } = useTheme();
  const close = useSheetDismiss();
  const now = today();
  const [y0, m0] = parts(value ?? start ?? (now > max ? max : now < min ? min : now));
  const [[y, m], go] = useState<[number, number]>([y0, m0]);
  const [y1, y2] = [parts(min)[0], parts(max)[0]];
  const years = Array.from({ length: y2 - y1 + 1 }, (_, i) => String(y2 - i));
  const pick = (d: string | null) => close(() => onChange(d));
  const cell = sz(46);
  return (
    <View style={{ gap: sp(10) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <IconButton icon="chevron-back" label="上個月" look="soft" onPress={() => go(addMonths(y, m, -1))} />
        <View style={{ flex: 1, flexDirection: "row", gap: sp(8) }}>
          <View style={{ flex: 1.2 }}>
            <Dropdown compact value={String(y)} options={years.map((x) => ({ key: x, label: `${x} 年` }))} onChange={(x) => go([Number(x), m])} />
          </View>
          <View style={{ flex: 1 }}>
            <Dropdown compact value={String(m)} options={Array.from({ length: 12 }, (_, i) => ({ key: String(i + 1), label: `${i + 1} 月` }))} onChange={(x) => go([y, Number(x)])} />
          </View>
        </View>
        <IconButton icon="chevron-forward" label="下個月" look="soft" onPress={() => go(addMonths(y, m, 1))} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {[..."日一二三四五六"].map((d) => (
          <Text key={d} variant="caption" tone="muted" center style={{ width: "14.2857%" }}>
            {d}
          </Text>
        ))}
        {monthCells(y, m).map((d, i) => {
          if (!d) return <View key={`x${i}`} style={{ width: "14.2857%", height: cell }} />;
          const on = d === value;
          const off = d < min || d > max;
          return (
            <Press key={d} label={dateLabel(d)} aria-selected={on} disabled={off} onPress={() => pick(d)} style={{ width: "14.2857%", height: cell, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : 1 }}>
              <View style={{ width: cell - 4, height: cell - 4, borderRadius: cell, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : undefined, borderWidth: d === now && !on ? 2 : 0, borderColor: c.accentText }}>
                <Text bold={on || d === now} style={{ color: on ? c.textOnAccent : c.text }}>
                  {Number(d.slice(8))}
                </Text>
              </View>
            </Press>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        {start ? null : (
          <View style={{ flex: 1 }}>
            <Button label="今天" variant="secondary" fullWidth disabled={now < min || now > max} onPress={() => pick(now)} />
          </View>
        )}
        {clearable && value ? (
          <View style={{ flex: 1 }}>
            <Button label="清掉日期" variant="cancel" fullWidth onPress={() => pick(null)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
