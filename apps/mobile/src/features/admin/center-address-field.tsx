import { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const FIELD = {
  address: { label: "中心地址", noun: "地址", max: 120, hint: "例如：台北市中山區某某路 1 號 3 樓" },
  parking: { label: "停車資訊", noun: "停車資訊", max: 200, hint: "例如：大樓地下室 B1 停車場，每小時 40 元" },
} as const;

/**
 * 教育中心地址／停車資訊（編輯中心頁，與 EDM 同一個面板）：地址顯示在課表卡與中心頁；停車資訊（杜杜龍 2026-12-11）顯示在課表卡地址下方。
 * 留空儲存＝清除；兩個欄位分開存、互不影響（後端只改有帶的欄位）。
 */
export function CenterAddressField({ center, current, onSaved, field = "address" }: { center: string; current: string; onSaved: () => void; field?: keyof typeof FIELD }) {
  const f = FIELD[field];
  const { c } = useTheme();
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(current), [current]);
  const save = async (address: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api("PUT", `/admin/center-info?center=${encodeURIComponent(center)}`, { [field]: address });
      onSaved();
      flashText(address.trim() ? `已更新${f.label}` : `已清除${f.label}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout">{f.label}</AppText>
      <TextInput
        value={draft}
        onChangeText={(v) => setDraft(v.slice(0, f.max))}
        placeholder={f.hint}
        placeholderTextColor={c.textMuted}
        accessibilityLabel={f.label}
        style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
      />
      <View style={styles.row}>
        <Button label={`儲存${f.noun}`} icon="checkmark-outline" loading={busy} disabled={busy || draft.trim() === current} onPress={() => save(draft)} />
        {current ? <Button variant="ghost" label="清除" disabled={busy} onPress={() => save("")} /> : null}
      </View>
      {err ? (
        <AppText variant="caption" tone="danger">
          {err}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});
