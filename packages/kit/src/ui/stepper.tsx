/** 加減數字：名稱在上，− 數字 ＋ 在下；按中間的數字可以直接打。 */
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { IconButton } from "./icon-button.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type StepperProps = {
  label?: string;
  /** 沒有寫名稱時，報讀要說的是哪一個數字。 */
  name?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
  /** 數字要怎麼寫（例：0 寫成「不能用」）；不給就是數字加單位。 */
  say?: (v: number) => string | undefined;
  /** 淡一點：跟著別的設定走的數字。 */
  soft?: boolean;
};
export function Stepper({ label, name = label ?? "", value, onChange, min = 0, max = 999, step = 1, unit = "", hint, say, soft }: StepperProps) {
  const { c, fs, sp, sz } = useTheme();
  const [typing, setTyping] = useState<string | null>(null);
  // 一次加減 0.01 這種：不要跑出 0.6300000000000001。
  const put = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n * 1000) / 1000)));
  const done = () => {
    if (typing && Number.isFinite(Number(typing))) put(Number(typing));
    setTyping(null);
  };
  const text = say?.(value) ?? `${value}${unit && !/^[%\s]/.test(unit) ? " " : ""}${unit}`;
  // 字放很大、說法很長時，中間那一格換行，不要把右邊的＋擠出畫面。
  const box = { minWidth: sz(72), minHeight: sz(46), flexShrink: 1, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={{ gap: sp(6) }}>
      {label ? (
        <Text variant="callout" bold>
          {label}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", maxWidth: "100%", borderRadius: 14, borderWidth: 1, borderColor: typing === null ? c.border : c.accent, backgroundColor: c.surface }}>
        <IconButton icon="remove" label={`${name}減少`} disabled={value <= min} onPress={() => put(value - step)} color={c.accentText} />
        {typing === null ? (
          <Press label={`${name}，現在是 ${text}，按了可以直接打數字`} onPress={() => setTyping("")} style={box}>
            <Text variant={soft ? "body" : "headline"} center aria-live="polite" tone={soft ? "muted" : undefined}>
              {text}
            </Text>
          </Press>
        ) : (
          <TextInput
            value={typing}
            onChangeText={(t) => setTyping(t.replace(step < 1 ? /[^\d.]/g : /\D/g, "").slice(0, 6))}
            placeholder={String(value)}
            placeholderTextColor={c.textMuted}
            aria-label={name}
            inputMode={step < 1 ? "decimal" : "numeric"}
            autoFocus
            autoComplete="off"
            onBlur={done}
            onSubmitEditing={done}
            style={[{ width: sz(72), height: sz(46), textAlign: "center", fontSize: Math.max(16, fs(17)), color: c.text }, { outlineStyle: "none" } as object]}
          />
        )}
        <IconButton icon="add" label={`${name}增加`} disabled={value >= max} onPress={() => put(value + step)} color={c.accentText} />
      </View>
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
