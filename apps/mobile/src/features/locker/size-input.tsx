import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText } from "@/ui";

/**
 * 容量輸入欄（杜杜龍 2026-12-16「容量單位要有 MB GB TB 三種單位選項，讓我自訂輸入文字，整數，取消用按＋－」）：
 * 左邊打整數、右邊選單位 MB／GB／TB。值一律以 GB 存（1GB＝1024MB、1TB＝1024GB）；
 * 打開時自動選最適合的單位（1024GB 顯示成 1TB、0.5GB 顯示成 512MB）。只能打整數，其他字元會被濾掉。
 * zero：數字是 0 時下方小字說明（例如「0＝不限容量」）。
 */
export type SizeUnit = "MB" | "GB" | "TB";
const UNITS: SizeUnit[] = ["MB", "GB", "TB"];
const FACTOR: Record<SizeUnit, number> = { MB: 1 / 1024, GB: 1, TB: 1024 };

/** GB 數字 → 最適合的「整數＋單位」。 */
export function sizeParts(gb: number): { n: number; unit: SizeUnit } {
  if (!gb) return { n: 0, unit: "GB" };
  if (gb >= 1024 && gb % 1024 === 0) return { n: gb / 1024, unit: "TB" };
  if (Number.isInteger(gb)) return { n: gb, unit: "GB" };
  return { n: Math.round(gb * 1024), unit: "MB" };
}
/** GB 數字 → 「512MB／10GB／2TB」（0 由呼叫的人決定怎麼寫）。 */
export const sizeLabel = (gb: number) => {
  const p = sizeParts(gb);
  return `${p.n}${p.unit}`;
};

export function SizeInput({ label, hint, value, zero, onChange }: { label: string; hint?: string; value: number; zero?: string; onChange: (gb: number) => void }) {
  const { c } = useTheme();
  const [unit, setUnit] = useState<SizeUnit>(() => sizeParts(value).unit);
  const [text, setText] = useState(() => String(sizeParts(value).n));
  // 外面改了值（例如「全部設成」、還原）：跟著換成最適合的單位。
  useEffect(() => {
    if (Math.abs((Number(text) || 0) * FACTOR[unit] - value) > 1e-9) {
      const p = sizeParts(value);
      setUnit(p.unit);
      setText(String(p.n));
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const emit = (t: string, u: SizeUnit) => onChange((Number(t) || 0) * FACTOR[u]);
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="body" style={{ fontWeight: "700" }}>{label}</AppText>
      {hint ? <AppText variant="caption" tone="muted">{hint}</AppText> : null}
      <View style={styles.row}>
        <TextInput
          {...NO_AUTOFILL}
          value={text}
          onChangeText={(t) => {
            const d = t.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 7);
            setText(d);
            emit(d, unit);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          accessibilityLabel={`${label}（${unit}）`}
          placeholder="0"
          placeholderTextColor={c.textMuted}
          style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />
        <View style={[styles.seg, { backgroundColor: c.surfaceMuted }]} accessibilityRole="radiogroup">
          {UNITS.map((u) => {
            const on = u === unit;
            return (
              <Pressable key={u} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={u} onPress={() => (setUnit(u), emit(text, u))} style={[styles.unit, on ? { backgroundColor: c.accent } : null]}>
                <AppText variant="callout" style={{ fontWeight: "800", color: on ? c.textOnAccent : c.text }}>{u}</AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
      {zero && !(Number(text) || 0) ? <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{zero}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { flex: 1, minWidth: 0, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, textAlign: "right" },
  seg: { flexDirection: "row", borderRadius: radius.md, padding: 3, gap: 2 },
  unit: { minWidth: 48, minHeight: minTouch - 6, borderRadius: radius.md - 2, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
});
