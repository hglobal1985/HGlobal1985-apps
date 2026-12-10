import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { Icon } from "./icon";
import { AppText } from "./text";

/**
 * 設定頁的數字設定共用元件（2026-11-21 由 app/admin/storage.tsx 搬來）。
 * 排版（杜杜龍 2026-12-10 手機實測：左文字＋右加減鈕擠同一行，字一大左邊就被擠成一兩個字寬）：
 * **名稱與說明一整行在上、加減鈕一整行在下**（減｜數字置中｜加），不論手機字多大都不會擠。
 * 設定頁所有「減／數字／加」一律用 `Stepper`（有名稱）或 `StepperBar`（只有加減那一條），不要再自己排。
 */
export function Stepper({ label, hint, value, min, max, step = 1, unit = "", zero, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step?: number; unit?: string; /** 數值是 0 時改顯示這段字（例如「不自動輪播」）。 */ zero?: string; onChange: (v: number) => void }) {
  return (
    <View style={styles.wrap}>
      <View style={{ gap: 2 }}>
        <AppText variant="body" style={{ fontWeight: "700" }}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant="caption" tone="muted">
            {hint}
          </AppText>
        ) : null}
      </View>
      <StepperBar label={label} value={value} min={min} max={max} step={step} text={value === 0 && zero ? zero : `${value}${unit}`} onChange={onChange} />
    </View>
  );
}

/** 只有「減｜數字｜加」那一條（名稱自己放在上面時用）。text＝中間顯示的字（預設＝數字）。 */
export function StepperBar({ label, value, min, max, step = 1, text, onChange }: { label: string; value: number; min: number; max: number; step?: number; text?: string; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const btn = (dir: -1 | 1) => {
    const off = dir < 0 ? value <= min : value >= max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${dir < 0 ? "減少" : "增加"}`}
        disabled={off}
        hitSlop={4}
        onPress={() => onChange(Math.round(Math.min(max, Math.max(min, value + dir * step)) * 1000) / 1000)}
        style={({ pressed }) => [styles.step, { borderColor: c.border, backgroundColor: c.surface, opacity: off ? 0.35 : pressed ? 0.7 : 1 }]}
      >
        <Icon name={dir < 0 ? "remove" : "add"} size={24} color={c.text} />
      </Pressable>
    );
  };
  return (
    <View style={styles.bar}>
      {btn(-1)}
      <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, textAlign: "center", fontWeight: "800" }}>
        {text ?? String(value)}
      </AppText>
      {btn(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  bar: { flexDirection: "row", alignItems: "center", gap: space.sm, maxWidth: 360 },
  step: { width: minTouch + 8, height: minTouch, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
