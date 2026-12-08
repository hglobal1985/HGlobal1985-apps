import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/ui/text";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";

/** people＝人物（杜杜龍 2026-12-07）：列出所有分享者的名片，放在「列表」右邊。 */
export type CourseViewMode = "series" | "chapter" | "people";

/**
 * 課程清單的顯示模式切換（右邊兩顆圖示，放在分類下拉旁）：
 * ▦ 系列＝一個系列一張封面；☰ 章節＝一堂課一列。目前的模式反白（深綠底白圖示）。
 * 「🏢 教育中心」分類方式已永久移除（杜杜龍 2026-12-05），不要加回來；中心改從「寰宇教育中心」專區進入。
 */
/**
 * wide＝平板（直橫式）與手機橫放（杜杜龍 2026-11-18）：各自獨立的按鈕＋文字，按鈕之間留間距；手機直式維持圖示併成一組。
 */
export function ViewToggle({ value, onChange, wide = false, onMyCenter }: { value: CourseViewMode; onChange: (v: CourseViewMode) => void; wide?: boolean; /** 有值＝顯示「中心」鈕（我所屬的中心卡首頁）；沒有所屬中心就不傳＝隱藏。 */ onMyCenter?: () => void }) {
  const { c } = useTheme();
  const item = (mode: CourseViewMode, icon: "grid-outline" | "list-outline" | "people-outline", label: string) => {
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
        {item("people", "people-outline", "人物")}
        {item("chapter", "list-outline", "單元")}
        {onMyCenter ? (
          <Pressable accessibilityRole="button" accessibilityLabel="我的中心" onPress={onMyCenter} style={[styles.wideBtn, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Ionicons name="business-outline" size={22} color={c.text} />
            <AppText variant="body" numberOfLines={1} style={{ color: c.text, fontWeight: "700" }}>
              中心
            </AppText>
          </Pressable>
        ) : null}
      </View>
    );
  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.surface }]} accessibilityRole="radiogroup">
      {item("series", "grid-outline", "所有系列")}
      {item("people", "people-outline", "人物")}
      {item("chapter", "list-outline", "單元")}
    </View>
  );
}

/**
 * 手機直式右上角的按鈕組（杜杜龍 2026-12-06；2026-12-07 加「人物」；2026-12-08 人物與列表交換位置）：全部｜人物｜列表｜分類 連成一體；每顆圖示下方有極小的中文字（不影響按鈕尺寸）。
 * 分類＝按下才跳分類上拉選單；已套用分類時變綠色「復原」（箭頭圖示），按下清除分類；全部＝所有系列；列表＝單元。
 */
export function ViewToggleGroup({ value, onChange, catOn, onCat, onCatClear, joined, onMyCenter }: { joined?: boolean; /** 有值＝最右邊多一顆「中心」（進入我所屬的中心卡首頁）；沒有所屬中心／非寰宇體系的自訂中心就不傳＝隱藏。 */ onMyCenter?: () => void; value: CourseViewMode; onChange: (v: CourseViewMode) => void; catOn: boolean; onCat: () => void; onCatClear: () => void }) {
  const { c } = useTheme();
  const seg = (key: string, icon: "pricetags-outline" | "refresh-outline" | "grid-outline" | "list-outline" | "people-outline" | "business-outline", label: string, on: boolean, press: () => void, radio: boolean) => (
    <Pressable key={key} accessibilityRole={radio ? "radio" : "button"} accessibilityState={radio ? { selected: on } : undefined} accessibilityLabel={label} onPress={press} style={[styles.btn, styles.fill, on && { backgroundColor: c.accent }]}>
      <Ionicons name={icon} size={20} color={on ? c.textOnAccent : c.text} />
      <AppText variant="caption" numberOfLines={1} style={{ fontSize: 9, lineHeight: 10, color: on ? c.textOnAccent : c.textMuted, fontWeight: "700" }}>
        {label}
      </AppText>
    </Pressable>
  );
  return (
    // 第一列分散對齊、填滿螢幕寬度（杜杜龍 2026-12-08）：每顆按鈕一樣寬，整組佔「按鈕數」份，左邊的搜尋鈕佔 1 份。
    <View style={[styles.wrap, { flex: onMyCenter ? 5 : 4, borderColor: c.border, backgroundColor: c.surface }, joined && { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }]}>
      {seg("series", "grid-outline", "全部", value === "series", () => onChange("series"), true)}
      {seg("people", "people-outline", "人物", value === "people", () => onChange("people"), true)}
      {seg("chapter", "list-outline", "列表", value === "chapter", () => onChange("chapter"), true)}
      <View style={{ width: 1, backgroundColor: c.border }} />
      {catOn ? seg("cat", "refresh-outline", "復原", true, onCatClear, false) : seg("cat", "pricetags-outline", "分類", false, onCat, false)}
      {onMyCenter ? (
        <>
          <View style={{ width: 1, backgroundColor: c.border }} />
          {seg("mycenter", "business-outline", "中心", false, onMyCenter, false)}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", borderWidth: 1, borderRadius: radius.md, overflow: "hidden", height: minTouch },
  wideWrap: { flexDirection: "row", gap: space.sm },
  wideBtn: { height: minTouch, flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: 10, borderWidth: 1, borderRadius: radius.md },
  btn: { width: 44, height: "100%", alignItems: "center", justifyContent: "center", gap: 1 },
  fill: { width: undefined, flex: 1, minWidth: 44 },
});
