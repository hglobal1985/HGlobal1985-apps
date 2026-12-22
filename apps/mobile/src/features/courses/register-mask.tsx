import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useBackToClose } from "@/lib/back-close";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, LOCK_MASK_BG, PillRow } from "@/ui";

/**
 * 課程頁的報名遮罩（杜杜龍 2026-12-22 選第 5 款＋第 3 款的標題與資格）：半透明黑底，由上往下＝
 * 鎖頭＋標題同一列 → 資格膠囊一列 → 操作按鈕（報名、輸入邀請碼、審核中…都放在這裡，頁面下方不再有固定的報名列）。
 * 內容比清單高時用 onHeight 回報高度，讓外層容器一起撐高，按鈕才不會被切掉。
 */
export function RegisterMask({ title, chips, note, children, onHeight }: { title: string; chips: string[]; note?: string; children: ReactNode; onHeight: (h: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={styles.mask}>
      <View style={styles.body} onLayout={(e) => onHeight(Math.ceil(e.nativeEvent.layout.height))}>
        <View style={styles.head}>
          <Ionicons name="lock-closed" size={24} color="#fff" />
          <AppText variant="title" style={{ color: "#fff" }}>
            {title}
          </AppText>
        </View>
        <PillRow style={{ justifyContent: "center", gap: 6 }}>
          {chips.map((t) => (
            <View key={t} style={[styles.chip, { backgroundColor: c.surfaceMuted }]}>
              <Text numberOfLines={1} style={[styles.chipText, { color: c.text }]}>
                {t}
              </Text>
            </View>
          ))}
        </PillRow>
        {note ? (
          <AppText variant="callout" style={{ color: "#fff", textAlign: "center" }}>
            {note}
          </AppText>
        ) : null}
        <View style={{ alignSelf: "stretch", marginTop: space.xs }}>{children}</View>
      </View>
    </View>
  );
}

/**
 * 「報名」與「輸入邀請碼」並排；按「輸入邀請碼」才在下面展開輸入框（杜杜龍 2026-12-22）。
 * 這門課沒有設邀請碼時，按鈕保留、灰色不能按（全站規則：不能用的功能不隱藏）。
 * 展開時按「上一頁」先收起輸入框，打到一半的字留著，不會離開課程頁。
 */
export function RegisterActions({ main, hasCode, busy, error, onCode, onNeedLogin }: { main: ReactNode; hasCode: boolean; busy: boolean; error?: string | null; onCode: (code: string) => void; onNeedLogin?: () => void }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const ready = !busy && !!code.trim();
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.row}>
        <View style={{ flex: 1.15 }}>{main}</View>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="輸入邀請碼" sub={hasCode ? undefined : "這門課沒有邀請碼"} disabled={!hasCode || busy} onPress={onNeedLogin ?? (() => setOpen((v) => !v))} fullWidth />
        </View>
      </View>
      {open && hasCode ? (
        <>
          <BackCloser onClose={() => setOpen(false)} />
          <View style={styles.row}>
            <TextInput
              {...NO_AUTOFILL}
              accessibilityLabel="邀請碼"
              value={code}
              onChangeText={(v) => setCode(v.slice(0, 40))}
              placeholder="請輸入邀請碼"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              onSubmitEditing={() => ready && onCode(code.trim())}
              style={[styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
            />
            <Button label="確定" loading={busy} disabled={!ready} onPress={() => onCode(code.trim())} />
          </View>
          <AppText variant="caption" style={{ color: "#fff", textAlign: "center" }}>
            {error ?? "邀請碼正確就不用審核，直接開通"}
          </AppText>
        </>
      ) : null}
    </View>
  );
}

function BackCloser({ onClose }: { onClose: () => void }) {
  useBackToClose(onClose);
  return null;
}

const styles = StyleSheet.create({
  mask: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 16, backgroundColor: LOCK_MASK_BG },
  // 上方多留一列的高度：標題不要和底下第一列教材的名稱疊在一起。
  body: { alignItems: "center", gap: space.md, paddingHorizontal: space.md, paddingTop: 68, paddingBottom: space.lg },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  chip: { flexShrink: 1, minWidth: 0, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  chipText: { fontSize: 12, lineHeight: 16, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { flex: 1, minWidth: 0, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 18, textAlign: "center" },
});
