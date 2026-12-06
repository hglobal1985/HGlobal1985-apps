import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/ui/text";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";

export type CourseViewMode = "series" | "chapter";

/**
 * 課程清單的顯示模式切換（右邊兩顆圖示，放在分類下拉旁）：
 * ▦ 系列＝一個系列一張封面；☰ 章節＝一堂課一列。目前的模式反白（深綠底白圖示）。
 * 「🏢 教育中心」分類方式已永久移除（杜杜龍 2026-12-05），不要加回來；中心改從「寰宇教育中心」專區進入。
 */
/**
 * wide＝平板（直橫式）與手機橫放（杜杜龍 2026-11-18）：各自獨立的按鈕＋文字，按鈕之間留間距；手機直式維持圖示併成一組。
 */
export function ViewToggle({ value, onChange, wide = false }: { value: CourseViewMode; onChange: (v: CourseViewMode) => void; wide?: boolean }) {
  const { c } = useTheme();
  const item = (mode: CourseViewMode, icon: "grid-outline" | "list-outline", label: string) => {
    const on = value === mode;
    if (wide)
      return (
        <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => onChange(mode)} style={[styles.wideBtn, { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface }]}>
          <Ionicons name={icon} size={22} color={on ? c.textOnAccent : c.text} />
          <AppText variant="body" numberOfLines={1} style={{ color: on ? c.textOnAccent : c.text, fontWeight: "700" }}>
            {label}
          </AppText>
        </Pressable>
      );
    return (
      <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => onChange(mode)} style={[styles.btn, on && { backgroundColor: c.accent }]}>
        <Ionicons name={icon} size={22} color={on ? c.textOnAccent : c.text} />
      </Pressable>
    );
  };
  if (wide)
    return (
      <View style={styles.wideWrap} accessibilityRole="radiogroup">
        {item("series", "grid-outline", "所有系列")}
        {item("chapter", "list-outline", "單元")}
      </View>
    );
  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.surface }]} accessibilityRole="radiogroup">
      {item("series", "grid-outline", "所有系列")}
      {item("chapter", "list-outline", "單元")}
    </View>
  );
}

/**
 * 手機直式右上角的三合一按鈕組（杜杜龍 2026-12-06）：全部｜列表｜分類 連成一體；每顆圖示下方有極小的中文字（不影響按鈕尺寸）。
 * 分類＝按下才跳分類上拉選單（有選時變綠、右上角小 ✕ 清除）；全部＝所有系列；列表＝單元。
 */
export function ViewToggleGroup({ value, onChange, catOn, onCat, onCatClear }: { value: CourseViewMode; onChange: (v: CourseViewMode) => void; catOn: boolean; onCat: () => void; onCatClear: () => void }) {
  const { c } = useTheme();
  const seg = (key: string, icon: "pricetags-outline" | "grid-outline" | "list-outline", label: string, on: boolean, press: () => void, radio: boolean) => (
    <Pressable key={key} accessibilityRole={radio ? "radio" : "button"} accessibilityState={radio ? { selected: on } : undefined} accessibilityLabel={label} onPress={press} style={[styles.btn, on && { backgroundColor: c.accent }]}>
      <Ionicons name={icon} size={20} color={on ? c.textOnAccent : c.text} />
      <AppText variant="caption" numberOfLines={1} style={{ fontSize: 9, lineHeight: 10, color: on ? c.textOnAccent : c.textMuted, fontWeight: "700" }}>
        {label}
      </AppText>
    </Pressable>
  );
  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.surface }]}>
      {seg("series", "grid-outline", "全部", value === "series", () => onChange("series"), true)}
      {seg("chapter", "list-outline", "列表", value === "chapter", () => onChange("chapter"), true)}
      <View style={{ width: 1, backgroundColor: c.border }} />
      <View style={{ flexDirection: "row" }}>
        {seg("cat", "pricetags-outline", "分類", catOn, onCat, false)}
        {catOn ? (
          <Pressable accessibilityRole="button" accessibilityLabel="清除分類篩選" onPress={onCatClear} hitSlop={4} style={{ position: "absolute", top: 1, right: 1, width: 16, height: 16, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="close" size={12} color={c.textOnAccent} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", borderWidth: 1, borderRadius: radius.md, overflow: "hidden", height: minTouch },
  wideWrap: { flexDirection: "row", gap: space.sm },
  wideBtn: { height: minTouch, flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: 10, borderWidth: 1, borderRadius: radius.md },
  btn: { width: 44, height: "100%", alignItems: "center", justifyContent: "center", gap: 1 },
});
