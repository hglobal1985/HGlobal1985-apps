/** 選一個（選項多、有說明）：按了從下面升起來，超過 12 個會有搜尋框。`<Select label="主辦中心" value={id} options={…} onChange={setId} />` */
import { Fragment, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { Field } from "./field.tsx";
import { FoldRows } from "./fold-rows.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { SheetRow } from "./sheet-row.tsx";
import { SheetScroll } from "./sheet-scroll.tsx";
import { Text } from "./text.tsx";

export type SelectOption<T extends string> = { key: T; label: string; sub?: string; icon?: IconName; count?: number; why?: string; danger?: boolean; /** 分組的小標題：和上一個不一樣時寫出來（打字找的時候不寫）。 */ group?: string };
export type SelectProps<T extends string> = {
  label: string;
  value: T | null;
  options: readonly SelectOption<T>[];
  onChange: (key: T) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  /** 每一組可以收合（平常都展開）。 */
  folds?: boolean;
  /** 可以清掉不選。 */
  onClear?: () => void;
  /** 清單裡沒有的可以直接新增：最上面一列「新增系列」，打了字找不到就變成「新增「…」」。what＝新增的是什麼。 */
  add?: { what: string; max: number; onAdd: (name: string) => void };
};
export function Select<T extends string>({ label, value, options, onChange, placeholder = "請選擇", hint, error, disabled, folds, onClear, add }: SelectProps<T>) {
  const { c, look, sz, sp } = useTheme();
  const [open, setOpen] = useState(false);
  const now = options.find((o) => o.key === value);
  const under = error || hint;
  const clear = !!onClear && !!now && !disabled;
  return (
    <View style={{ gap: sp(6), minWidth: 0 }}>
      <Text variant="callout" bold>
        {label}
      </Text>
      <View>
        <Press
          label={`${label}，${now?.label ?? placeholder}`}
          aria-expanded={open}
          squeeze="row"
          disabled={disabled}
          onPress={() => setOpen(true)}
          style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(50), paddingHorizontal: sp(14), borderRadius: look.field.radius, borderWidth: error ? 2 : 1, borderColor: error ? c.danger : c.border, backgroundColor: look.field.kind === "fill" ? c.surfaceMuted : c.surface, opacity: disabled ? 0.5 : 1 }}
        >
          <Text lines={1} tone={now ? "default" : "muted"} style={{ flex: 1, paddingRight: clear ? sz(36) : 0 }}>
            {now?.label ?? placeholder}
          </Text>
          <Icon name="chevron-down" size={20} color={c.textMuted} />
        </Press>
        {clear ? (
          // 放在選單那顆按鈕的外面：按鈕裡不可以再包按鈕。
          <Press label={`清掉${label}`} onPress={onClear} style={{ position: "absolute", top: 0, bottom: 0, right: sp(14) + 24, width: sz(44), alignItems: "center", justifyContent: "center" }}>
            <Icon name="close-circle" size={20} color={c.textMuted} />
          </Press>
        ) : null}
      </View>
      {under ? (
        <Text variant="caption" tone={error ? "danger" : "muted"}>
          {under}
        </Text>
      ) : null}
      {open ? (
        <BottomSheet title={label} scroll={false} onClose={() => setOpen(false)}>
          <Options options={options} value={value} onChange={onChange} add={add} folds={folds} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
function Options<T extends string>({ options, value, onChange, add, folds }: Pick<SelectProps<T>, "folds" | "options" | "value" | "onChange" | "add">) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const word = q.trim().toLowerCase();
  const [naming, setNaming] = useState(false);
  const name = q.replace(/\s+/g, " ").trim().slice(0, add?.max);
  const born = add && name && !options.some((o) => o.label.trim().toLowerCase() === name.toLowerCase());
  const make = () => (born ? close(() => add.onAdd(name)) : undefined);
  const list = word ? options.filter((o) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(word)) : options;
  return (
    <View style={{ gap: sp(8) }}>
      {options.length > 12 || add ? <Field key={naming ? "name" : "find"} kind="search" icon={naming ? "add" : undefined} value={q} onChange={setQ} max={add?.max} autoFocus={naming} onEnter={naming ? make : undefined} placeholder={naming ? `打新${add!.what}的名稱` : add ? "打幾個字找，沒有就直接新增" : "打幾個字找"} /> : null}
      <SheetScroll>
        {born ? <SheetRow icon="add" title={`新增「${name}」`} subtitle={`變成新的${add.what}`} onPress={make} /> : add && !name ? <SheetRow icon="add" title={`新增${add.what}`} subtitle={naming ? "在上面打名稱" : undefined} onPress={() => setNaming(true)} /> : null}
        {folds ? <FoldRows items={list} flat={!!word} render={(o) => <SheetRow title={o.label} subtitle={o.sub} selected={o.key === value} onPress={() => close(() => onChange(o.key))} />} /> : list.map((o, i) => (
          <Fragment key={o.key}>
            {!word && o.group && o.group !== list[i - 1]?.group ? (
              <Text variant="caption" bold tone="muted" style={{ paddingTop: i ? sp(14) : sp(2), paddingBottom: sp(2) }}>
                {o.group}
              </Text>
            ) : null}
            <SheetRow title={o.label} subtitle={o.sub} icon={o.icon} count={o.count} why={o.why} danger={o.danger} selected={o.key === value} onPress={() => close(() => onChange(o.key))} />
          </Fragment>
        ))}
        {list.length || born ? null : (
          <Text tone="muted" center style={{ padding: 24 }}>
            沒有「{q.trim()}」
          </Text>
        )}
      </SheetScroll>
    </View>
  );
}
