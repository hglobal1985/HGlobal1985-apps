import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** 停車資訊多筆（存成換行分隔；每筆「名稱｜網址」，網址可省略）。 */
export const parkingLines = (s?: string | null) => (s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
type Row = { name: string; url: string };
const toRow = (line: string): Row => {
  const [a, ...rest] = line.split("｜");
  const a1 = (a ?? "").trim();
  if (!rest.length && /^https?:\/\//i.test(a1)) return { name: "", url: a1 };
  return { name: a1, url: rest.join("｜").trim() };
};
const toLine = (r: Row) => {
  const name = r.name.replace(/｜/g, " ").trim();
  const url = r.url.trim();
  return name && url ? `${name}｜${url}` : name || url;
};

/**
 * 中心停車資訊（杜杜龍 2026-12-11：可以新增多筆；是網址的那一列在課表卡上變成可點的連結）。
 * 每筆一個輸入框、右邊可刪；「＋新增一筆」最多 10 筆；按「儲存停車資訊」一次存全部（空白的自動略過）。
 */
export function CenterParkingField({ center, current, onSaved }: { center: string; current: string; onSaved: () => void }) {
  const { c } = useTheme();
  const init = (): Row[] => (parkingLines(current).length ? parkingLines(current).map(toRow) : [{ name: "", url: "" }]);
  const [rows, setRows] = useState<Row[]>(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setRows(init()), [current]);
  const cleaned = rows.map(toLine).filter(Boolean);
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
        可以填多筆。每筆填「名稱」；有地圖網址就一起貼上，課表卡上會出現「地圖 ›」可以點開；只填名稱＝文字提醒（例如「大樓無停車位，請勿停騎樓」）。
      </AppText>
      {rows.map((v, i) => (
        <View key={i} style={[styles.item, { borderColor: c.border }]}>
          <View style={{ flex: 1, gap: space.xs }}>
            <TextInput
              value={v.name}
              onChangeText={(t) => setRows((r) => r.map((x, j) => (j === i ? { ...x, name: t.slice(0, 60) } : x)))}
              placeholder="名稱，例如：嘉豐公有停車場（步行 3 分）"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`停車資訊第 ${i + 1} 筆名稱`}
              style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <TextInput
              value={v.url}
              onChangeText={(t) => setRows((r) => r.map((x, j) => (j === i ? { ...x, url: t.trim().slice(0, 300) } : x)))}
              placeholder="地圖網址（可不填；不填＝只顯示文字提醒）"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              keyboardType="url"
              accessibilityLabel={`停車資訊第 ${i + 1} 筆網址`}
              style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`刪除第 ${i + 1} 筆`} onPress={() => setRows((r) => (r.length > 1 ? r.filter((_, j) => j !== i) : [{ name: "", url: "" }]))} hitSlop={6} style={styles.del}>
            <Icon name="trash-outline" size={22} color={c.danger} />
          </Pressable>
        </View>
      ))}
      <View style={styles.row}>
        {rows.length < 10 ? <Button variant="ghost" label="＋新增一筆" disabled={busy} onPress={() => setRows((r) => [...r, { name: "", url: "" }])} /> : null}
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
  item: { flexDirection: "row", alignItems: "center", gap: space.xs, borderWidth: 1, borderRadius: radius.md, padding: space.xs },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  del: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});
