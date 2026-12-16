import * as Clipboard from "expo-clipboard";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 全站「貼上」按鈕（杜杜龍 2026-12-16：新增連結一律要有「貼上」，模組化、不可每頁各做一份）：
 * 深綠底、剪貼簿圖示＋「貼上」，放在網址輸入框右邊同一列。讀剪貼簿失敗或沒內容時用一句話提醒。
 * 有網址欄的地方一律用 `UrlField`（輸入框＋貼上鈕）；輸入框自己排版的才單獨用 `PasteButton`。
 */
export function PasteButton({ onPaste, label = "貼上剪貼簿的連結" }: { onPaste: (text: string) => void; /** 給讀螢幕軟體的說明。 */ label?: string }) {
  const { c } = useTheme();
  const paste = async () => {
    try {
      const text = (await Clipboard.getStringAsync()).trim();
      if (!text) return flashText("剪貼簿裡沒有內容，請先複製連結");
      onPaste(text);
    } catch {
      flashText("無法讀取剪貼簿，請長按輸入框手動貼上");
    }
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => void paste()} style={({ pressed }) => [styles.btn, { backgroundColor: c.accent }, pressed && { opacity: 0.8 }]}>
      <Icon name="clipboard-outline" size={20} color={c.textOnAccent} />
      <AppText variant="callout" style={{ color: c.textOnAccent, fontWeight: "700" }}>
        貼上
      </AppText>
    </Pressable>
  );
}

/** 網址輸入欄（標籤＋輸入框＋右邊「貼上」鈕；網址鍵盤、不自動大寫）。 */
export function UrlField({ label = "網址", value, onChange, placeholder = "https://", hint }: { label?: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" tone="muted">
        {label}
      </AppText>
      <View style={styles.row}>
        <TextInput
          {...NO_AUTOFILL}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={label}
          style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        />
        <PasteButton label={`貼上${label}`} onPaste={onChange} />
      </View>
      {hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: minTouch, paddingHorizontal: space.md, borderRadius: radius.md, flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { flex: 1, minWidth: 0, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});
