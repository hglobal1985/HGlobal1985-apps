import { useEffect, useRef, useState } from "react";
import { useBorderW } from "@/lib/elder-mode";
import { Pressable, ScrollView, StyleSheet, TextInput, View, type StyleProp, type TextStyle } from "react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText } from "@/ui";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/** 把命中的字加粗。 */
function Highlight({ text, q, color }: { text: string; q: string; color: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <AppText variant="body" style={{ color }}>{text}</AppText>;
  return (
    <AppText variant="body" style={{ color }}>
      {text.slice(0, i)}
      <AppText variant="body" style={{ color, fontWeight: "800" }}>
        {text.slice(i, i + q.length)}
      </AppText>
      {text.slice(i + q.length)}
    </AppText>
  );
}

/**
 * 輸入「一個字」就跳出關連詞的輸入框（杜杜龍 2026-11-15：詞庫未來約 50 個，不用膠囊標籤）。
 * 關連詞以下拉清單顯示在輸入框正下方（放在版面內、不浮動，不會被面板底部按鈕或鍵盤遮住），可捲動，點一列填入。
 * 要改關連詞的呈現只改這個元件；目前用在主講人／分享者的「職稱」（詞庫：中央會員系統 job_title）。
 */
/**
 * 關連詞查詢：有輸入（≥1 個字）且游標在欄位內才查，延遲 200ms，回傳最多 50 筆。
 * openOnFocus（上手白金、上手鑽石、會後會小組，串接指令 2026-12-08.1）：游標一進欄位、還沒打字也查（中央回達門檻的會員名字＋關聯詞，最多 100 筆）。
 */
export function useSuggestions(value: string, pool: "job_title" | "sharer_name" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "education_system" | "app_referral_friend" | "app_referral_line_group", active: boolean, openOnFocus = false, /** 額外查詢參數（例：plat=…、center=…，杜杜龍 2026-12-13 聰明關聯詞）。 */ extra = ""): string[] {
  const [list, setList] = useState<string[]>([]);
  const seq = useRef(0);
  const q = value.trim();
  useEffect(() => {
    if (!active || (!q && !openOnFocus)) {
      setList([]);
      return;
    }
    const id = ++seq.current;
    const t = setTimeout(() => {
      // 職稱＝中央詞庫；分享者姓名＝行動大學裡已經用過的名字（日後改由講師名單提供）。
      api<string[]>("GET", pool === "sharer_name" ? `/admin/sharer-names?q=${encodeURIComponent(q)}` : `/me/vocab?pool=${pool}&q=${encodeURIComponent(q)}${extra ? `&${extra}` : ""}`)
        .then((r) => id === seq.current && setList(r.filter((x) => x !== value).slice(0, q ? 50 : 100)))
        .catch(() => id === seq.current && setList([]));
    }, q ? 200 : 0);
    return () => clearTimeout(t);
  }, [value, active, extra, openOnFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  return list;
}

/** 關連詞下拉清單（滿版寬、最多約 6 列高、可捲動、點一列填入）。 */
export function SuggestList({ list, q, onPick }: { list: string[]; q: string; onPick: (v: string) => void }) {
  const { c } = useTheme();
  if (!list.length) return null;
  return (
    <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]} accessibilityRole="list">
      <ScrollView style={{ maxHeight: 264 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {list.map((x, i) => (
          <Pressable key={x} accessibilityRole="button" accessibilityLabel={`選用 ${x}`} onPress={() => onPick(x)} style={[styles.row, i > 0 && { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <Highlight text={x} q={q.trim()} color={c.text} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}


/** 只有輸入框（清單由外面放，例如兩欄並排時清單要放在整列下方）。 */
export function SuggestField({ value, onChange, onFocusChange, accessibilityLabel, placeholder, maxLength = 50, inputStyle, editable = true }: { value: string; onChange: (v: string) => void; onFocusChange: (f: boolean) => void; accessibilityLabel: string; placeholder?: string; maxLength?: number; inputStyle?: StyleProp<TextStyle>; /** false＝不能打字（例如勾了「無」）。 */ editable?: boolean }) {
  const { c } = useTheme();
  const bw = useBorderW(1);
  return (
    <TextInput {...NO_AUTOFILL}
      value={value}
      editable={editable}
      onChangeText={(v) => onChange(v.slice(0, maxLength))}
      onFocus={() => onFocusChange(true)}
      onBlur={() => setTimeout(() => onFocusChange(false), 250)}
      placeholder={placeholder}
      placeholderTextColor={c.textMuted}
      accessibilityLabel={accessibilityLabel}
      autoCorrect={false}
      style={[styles.box, type.body, { color: c.text, borderColor: c.border, borderWidth: bw, backgroundColor: c.surface }, inputStyle]}
    />
  );
}

const styles = StyleSheet.create({
  box: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, justifyContent: "center" },
  list: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  row: { minHeight: minTouch, paddingHorizontal: space.md, justifyContent: "center" },
});
