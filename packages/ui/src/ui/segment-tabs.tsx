import { Animated, Pressable, StyleSheet, View } from "react-native";
import { usePermOptions } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import { AppText } from "./text";
import { flashText } from "./flash-notice";

/**
 * 兩段（或多段）切換鈕（杜杜龍 2026-11-21 統一：中心頁「課程｜清單」、系列頁與課程頁「詳細列表｜縮圖」都用這一款）：
 * 全寬、淡灰底軌道、目前選的是深綠實心白字。要改外觀只改這個檔案；新增任何全寬的分類切換一律用它。
 */
/**
 * perm（功能權限模組，lib/perm-point.tsx）：設定功能頁裡「切換檢視用的子分頁」請給一個這一頁裡唯一的代碼（例如 `perm="tabs"`），
 * 超級管理員就能分配每個分頁誰看得到。**拿來當表單開關／選項（選了就存檔）的不要給**，否則看不到的選項會被自動換掉。
 */
export function SegmentTabs<T extends string>({ options: all, value, onChange, perm, height }: { /** 整條的高度交給外面控制（會動的數值）：檔案分享頁往上捲時標籤列跟著慢慢變矮（杜杜龍 2026-12-17）。沒給＝固定高度。 */ height?: Animated.AnimatedInterpolation<number> | Animated.Value; options: { key: T; label: string; /** 文字前面的小圖示（選填）。 */ icon?: IconName; /** 這個分頁目前不能用的原因（杜杜龍 2026-12-11：不能用的保持顯示、灰色）：有值＝灰色，點了跳出這句說明。 */ off?: string }[]; value: T; onChange: (key: T) => void; perm?: string }) {
  const { c } = useTheme();
  const { options, marker } = usePermOptions("tab", perm, all, value, onChange);
  const bar = (
    <Animated.View style={[styles.seg, { backgroundColor: c.surfaceMuted }, height ? { height, overflow: "hidden" } : null]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        const src = all.find((a) => a.key === o.key);
        const icon = src?.icon;
        const off = src?.off;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on, disabled: !!off }} accessibilityLabel={o.label} onPress={() => (off ? flashText(off) : onChange(o.key))} style={[styles.btn, height ? { minHeight: 0 } : null, on ? { backgroundColor: c.accent } : null, off ? { opacity: 0.35 } : null]}>
            {icon ? <Icon name={icon} size={18} color={on ? c.textOnAccent : c.text} /> : null}
            <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", color: on ? c.textOnAccent : c.text }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </Animated.View>
  );
  if (!marker) return bar;
  return (
    <View style={{ gap: space.xs, alignSelf: "stretch" }}>
      {marker}
      {bar}
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: "row", borderRadius: radius.md, padding: 3, alignSelf: "stretch" },
  btn: { flex: 1, minHeight: 40, borderRadius: radius.sm, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
});
