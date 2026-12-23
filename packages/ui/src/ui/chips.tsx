import { Pressable, StyleSheet, View } from "react-native";
import { usePermOptions } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText } from "./text";

/** 單選的圓角選項列（自訂元件，不使用原生下拉）。 */
/**
 * perm（功能權限模組，lib/perm-point.tsx）：設定功能頁裡「篩選用的分類標籤」請給一個這一頁裡唯一的代碼（例如 `perm="status"`），
 * 超級管理員就能分配整排、或每個標籤誰看得到。**拿來當表單選項（選了會存進資料）的不要給**，否則看不到的選項會被自動換掉。
 */
export function Chips<T extends string>({ options: all, value, onChange, label, title, perm }: { options: { key: T; label: string }[]; value: T | null; onChange: (key: T) => void; label?: string; /** 顯示在選項上方的標題（杜杜龍 2026-11-18：選項列一定要有看得到的標題；label 只給讀屏）。 */ title?: string; perm?: string }) {
  const { c } = useTheme();
  const { options, marker, hiddenAll } = usePermOptions("chip", perm, all, value, onChange, title || label);
  if (hiddenAll) return null;
  const row = (
    <View style={styles.row} accessibilityLabel={label ?? title}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.chip, { backgroundColor: active ? c.accent : c.surface, borderColor: active ? c.accent : c.border }]}
          >
            <AppText variant="callout" style={{ color: active ? c.textOnAccent : c.text, fontWeight: "600" }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
  if (!title && !marker) return row;
  return (
    <View style={{ gap: space.xs }}>
      {marker}
      {title ? (
        <AppText variant="callout" tone="muted" style={{ fontWeight: "700" }}>
          {title}
        </AppText>
      ) : null}
      {row}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  // 字太長時在框裡換行，不可超出畫面被切掉（杜杜龍 2026-12-23 截圖：排序規則第一個選項右邊看不到）
  chip: { maxWidth: "100%", minHeight: minTouch - 8, paddingHorizontal: space.md, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
});
