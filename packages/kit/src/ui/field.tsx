/** 輸入框：上面名稱、中間框、下面說明或錯誤。`<Field label="名字" value={name} onChange={setName} />` */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TextInput, type TextInputInstance, View, type TextInputProps } from "react-native";
import { isWeb } from "../theme/device";
import { useTheme } from "../theme/theme.tsx";
import { fitLine } from "./fit-line.ts";
import { Icon, type IconName } from "./icon";
import { PasteButton, type Taken } from "./paste-button.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type FieldProps = {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** 提示的字放不下就自動縮小，整句看得完（打進去的字照原本的大小）。 */
  fitHint?: boolean;
  /** 小字說明。 */
  hint?: string;
  /** 填錯了：紅框＋這句話，取代說明。 */
  error?: string | null;
  multiline?: boolean;
  /** 多行時至少幾行；預設 3。 */
  rows?: number;
  /** 跳出哪一種鍵盤。 */
  kind?: "text" | "number" | "tel" | "email" | "url" | "search" | "password";
  max?: number;
  /** 左邊的圖示；null＝搜尋框也不放（很窄的地方）。 */
  icon?: IconName | null;
  right?: ReactNode;
  /** 一鍵清空的 ×（搜尋框預設有）。 */
  clearable?: boolean;
  /** 右邊的「貼上」，有東西以後變成「清除」（代替 ×）。網址格自動就有；不是用貼的（例如自己取短網址）給 false。 */
  paste?: boolean;
  /** 貼進來就被收走的格子：已經收了東西沒有、怎麼清掉。 */
  taken?: Taken;
  disabled?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
};
const KEYBOARD: Record<NonNullable<FieldProps["kind"]>, TextInputProps["inputMode"]> = { text: "text", number: "numeric", tel: "tel", email: "email", url: "url", search: "search", password: "text" };

export function Field({ label, value, onChange, placeholder, fitHint, hint, error, multiline, rows = 3, kind = "text", max, icon, right, clearable = kind === "search", paste = kind === "url", taken, disabled, autoFocus, onEnter, onFocus, onBlur }: FieldProps) {
  const { c, look, fs, sz, sp } = useTheme();
  const [on, setOn] = useState(false);
  const fill = look.field.kind === "fill";
  const lead = icon === undefined && kind === "search" ? "search" : icon;
  const under = error || hint;
  const box = useRef<TextInputInstance>(null);
  const [wide, setWide] = useState<number | null>(null);
  // iPhone（iOS 26.1 以前）不會讓輸入框自己跟著內容長高（fieldSizing）：照裡面的字撐開，清空才縮回去。
  useEffect(() => {
    const el = multiline && isWeb && !CSS.supports("field-sizing", "content") ? (box.current as unknown as HTMLElement | null) : null;
    if (!el) return;
    if (!value) el.style.height = "";
    else if (el.scrollHeight > el.clientHeight) el.style.height = `${el.scrollHeight}px`;
  }, [multiline, value]);
  return (
    <View style={{ gap: sp(6) }}>
      {label ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: sp(8) }}>
          <Text variant="callout" bold style={{ flexShrink: 1 }}>
            {label}
          </Text>
          {max && value.length > max * 0.7 ? (
            <Text variant="caption" tone={value.length > max ? "danger" : "muted"}>
              {value.length}/{max}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: multiline ? "flex-start" : "center",
          gap: sp(8),
          minHeight: sz(50),
          borderRadius: look.field.radius,
          borderWidth: kind === "search" || on || error ? 2 : 1,
          margin: kind === "search" || on || error ? 0 : 1,
          borderColor: error ? c.danger : on || kind === "search" ? c.accent : fill ? c.surfaceMuted : c.border,
          backgroundColor: fill && !on ? c.surfaceMuted : c.surface,
          paddingHorizontal: sp(14),
          opacity: disabled ? 0.55 : 1,
        }}
      >
        {lead ? <Icon name={lead} size={22} color={c.textMuted} /> : null}
        <TextInput
          ref={box}
          onLayout={fitHint ? (e) => setWide(e.nativeEvent.layout.width) : undefined}
          {...({ dataSet: fitHint ? { hint: "" } : undefined } as object)}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          aria-label={label ?? placeholder}
          aria-invalid={!!error}
          editable={!disabled}
          autoFocus={autoFocus}
          multiline={multiline}
          numberOfLines={multiline ? rows : 1}
          inputMode={KEYBOARD[kind]}
          secureTextEntry={kind === "password"}
          autoCapitalize={kind === "text" ? undefined : "none"}
          // 不讓瀏覽器自動填入地址、信用卡（會員常被跳出來的東西嚇到）。
          autoComplete="off"
          returnKeyType={kind === "search" ? "search" : undefined}
          onSubmitEditing={onEnter}
          onFocus={() => {
            setOn(true);
            onFocus?.();
          }}
          onBlur={() => {
            setOn(false);
            onBlur?.();
          }}
          style={[
            { flex: 1, minWidth: 0, minHeight: sz(46), paddingVertical: multiline ? sp(11) : 0, fontSize: Math.max(16, fs(16)), lineHeight: multiline ? fs(24) : undefined, color: c.text, textAlignVertical: multiline ? "top" : "center" },
            { outlineStyle: "none", resize: "none" } as object,
            fitHint && ({ "--hg-hint": `${fitLine(placeholder ?? "", wide && wide - 2, Math.max(16, fs(16)), 9)}px` } as object),
            // 多行的：跟著內容長高（最少 rows 行、最多 14 行），不用在小框裡面捲。
            multiline && ({ fieldSizing: "content", minHeight: fs(24) * rows + sp(22), maxHeight: fs(24) * 14 + sp(22) } as object),
          ]}
        />
        {paste && !disabled ? <PasteButton value={value} onChange={onChange} multiline={multiline} taken={taken} /> : null}
        {clearable && !paste && value && !disabled ? (
          <Press label="清空" onPress={() => onChange("")} style={{ padding: 6, marginRight: -6 }}>
            <Icon name="close-circle" size={22} color={c.textMuted} />
          </Press>
        ) : null}
        {right}
      </View>
      {under ? (
        <Text variant="caption" tone={error ? "danger" : "muted"} role={error ? "alert" : undefined}>
          {under}
        </Text>
      ) : null}
    </View>
  );
}
