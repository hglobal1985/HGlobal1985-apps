import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, CENTER_TAB_DEFAULT_LABEL, normalizeCenterTabs, type CenterTabSetting } from "@/api/client";
import { useSheetSave } from "@/features/course-edit/edit-sheet";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Check, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 中心卡分類標籤（杜杜龍 2026-12-09，只有超級管理員）：全部中心卡共用的「課表／EDM／重播／附件／相簿」——
 * 每個可改顯示名稱（最多 8 字）、用 ▲▼ 調整左右順序、取消勾選＝隱藏（至少留一個）。存在畫面設定的 `centerTabs`。
 * 手機好操作：不拖曳，用大按鈕上下移；按「儲存」才生效。
 */
export function CenterTabsEditor() {
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const saved = normalizeCenterTabs(config.centerTabs);
  const [tabs, setTabs] = useState<CenterTabSetting[]>(saved);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(tabs) !== JSON.stringify(saved);
  const set = (i: number, p: Partial<CenterTabSetting>) => setTabs((t) => t.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) =>
    setTabs((t) => {
      const n = [...t];
      const j = i + d;
      if (j < 0 || j >= n.length) return t;
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });
  const save = async (next: CenterTabSetting[]) => {
    if (next.every((x) => x.hidden)) return flashText("至少要顯示一個分類標籤");
    setBusy(true);
    try {
      await api("PUT", "/admin/ui-config", { centerTabs: next });
      reload();
      setTabs(normalizeCenterTabs(next));
      flashText("已更新中心卡分類標籤");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useSheetSave({ label: "儲存分類標籤", onPress: () => save(tabs), busy, dirty });
  const arrow = (label: string, icon: "chevron-up" | "chevron-down", onPress: () => void, disabled: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={[styles.arrow, { borderColor: c.border, backgroundColor: c.surface, opacity: disabled ? 0.35 : 1 }]}>
      <Icon name={icon} size={22} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.sm }}>
      {tabs.map((t, i) => (
        <View key={t.key} style={[styles.row, { borderColor: c.border, backgroundColor: t.hidden ? c.surfaceMuted : c.surface }]}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <TextInput {...NO_AUTOFILL}
              value={t.label}
              onChangeText={(v) => set(i, { label: v.slice(0, 8) })}
              placeholder={CENTER_TAB_DEFAULT_LABEL[t.key]}
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`${CENTER_TAB_DEFAULT_LABEL[t.key]}的顯示名稱`}
              style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <Check label={`顯示（原名：${CENTER_TAB_DEFAULT_LABEL[t.key]}）`} value={!t.hidden} onChange={(v) => set(i, { hidden: !v })} />
          </View>
          <View style={{ gap: 6 }}>
            {arrow(`${t.label} 往左（上移）`, "chevron-up", () => move(i, -1), i === 0)}
            {arrow(`${t.label} 往右（下移）`, "chevron-down", () => move(i, 1), i === tabs.length - 1)}
          </View>
        </View>
      ))}
      <AppText variant="caption" tone="muted">由上到下＝中心頁由左到右的順序。「附件」勾選顯示時，也要那個中心有檔案、連結教材或附件才會出現。</AppText>
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        <Button variant="ghost" label="還原預設" disabled={busy} onPress={() => setTabs(normalizeCenterTabs([]))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, padding: space.sm },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  arrow: { width: 48, height: 44, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
