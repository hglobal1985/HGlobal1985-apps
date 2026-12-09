import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, CENTER_TAB_DEFAULT_LABEL, normalizeCenterTabs, type CenterTabSetting } from "@/api/client";
import { useCoverMedia } from "@/features/courses/cover-media";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Check, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 中心卡分類標籤（杜杜龍 2026-12-09）：各中心卡獨立設定（非共用），能編輯這個中心的人都能改；「課表／EDM／重播／相簿」——
 * 每個可改顯示名稱（最多 8 字）、用 ▲▼ 調整左右順序、取消勾選＝隱藏（至少留一個）。存在 center_cover_cfg.tabs（PUT /admin/cover-media/config）。
 * 手機好操作：不拖曳，用大按鈕上下移；按「儲存」才生效。
 */
export function CenterTabsEditor({ center, onSaved }: { center: string; onSaved?: () => void }) {
  const { c } = useTheme();
  const cm = useCoverMedia("center", center);
  const saved = cm.tabs;
  const [tabs, setTabs] = useState<CenterTabSetting[]>(saved);
  // 設定讀到之前先顯示預設；讀到後（還沒動過）換成這個中心的設定。
  const savedKey = JSON.stringify(saved);
  const [base, setBase] = useState(savedKey);
  if (base !== savedKey) {
    setBase(savedKey);
    if (JSON.stringify(tabs) === base) setTabs(saved);
  }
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
      await api("PUT", "/admin/cover-media/config", { kind: "center", key: center, tabs: next });
      setTabs(normalizeCenterTabs(next));
      cm.reload();
      onSaved?.();
      flashText("已更新這個中心的分類標籤");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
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
            <TextInput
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
      <AppText variant="caption" tone="muted">由上到下＝中心頁由左到右的順序。「檔案」有內容才自動出現，固定排在「{tabs.find((x) => x.key === "list")?.label || "重播"}」後面。</AppText>
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        <Button label="儲存分類標籤" icon="checkmark-outline" loading={busy} disabled={busy || !dirty} onPress={() => void save(tabs)} />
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
