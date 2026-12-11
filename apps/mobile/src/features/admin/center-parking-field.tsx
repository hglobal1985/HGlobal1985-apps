import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** 停車資訊多筆（存成換行分隔）。 */
export const parkingLines = (s?: string | null) => (s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

/**
 * 中心停車資訊（杜杜龍 2026-12-11：可以新增多筆；是網址的那一列在課表卡上變成可點的連結）。
 * 每筆一個輸入框、右邊可刪；「＋新增一筆」最多 10 筆；按「儲存停車資訊」一次存全部（空白的自動略過）。
 */
export function CenterParkingField({ center, current, onSaved }: { center: string; current: string; onSaved: () => void }) {
  const { c } = useTheme();
  const init = () => (parkingLines(current).length ? parkingLines(current) : [""]);
  const [rows, setRows] = useState<string[]>(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setRows(init()), [current]);
  const cleaned = rows.map((x) => x.trim()).filter(Boolean);
  const dirty = cleaned.join("\n") !== parkingLines(current).join("\n");
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("PUT", `/admin/center-info?center=${encodeURIComponent(center)}`, { parking: cleaned });
      onSaved();
      flashText(cleaned.length ? "已更新停車資訊" : "已清除停車資訊");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout">停車資訊</AppText>
      <AppText variant="caption" tone="muted">
        可以填多筆；貼網址（例如 Google 地圖連結）的那一筆，在課表卡上可以直接點開。
      </AppText>
      {rows.map((v, i) => (
        <View key={i} style={styles.line}>
          <TextInput
            value={v}
            onChangeText={(t) => setRows((r) => r.map((x, j) => (j === i ? t.slice(0, 200) : x)))}
            placeholder={i === 0 ? "例如：大樓地下室 B1 停車場，每小時 40 元" : "再一筆停車資訊或網址"}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={`停車資訊第 ${i + 1} 筆`}
            style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={`刪除第 ${i + 1} 筆`} onPress={() => setRows((r) => (r.length > 1 ? r.filter((_, j) => j !== i) : [""]))} hitSlop={6} style={styles.del}>
            <Icon name="trash-outline" size={22} color={c.danger} />
          </Pressable>
        </View>
      ))}
      <View style={styles.row}>
        {rows.length < 10 ? <Button variant="ghost" label="＋新增一筆" disabled={busy} onPress={() => setRows((r) => [...r, ""])} /> : null}
        <Button label="儲存停車資訊" icon="checkmark-outline" loading={busy} disabled={busy || !dirty} onPress={save} />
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
  line: { flexDirection: "row", alignItems: "center", gap: space.xs },
  input: { flex: 1, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  del: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});
