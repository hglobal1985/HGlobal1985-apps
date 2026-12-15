import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { ME_TILE_NAMES } from "./me-grid";
import { QUICK_MAX } from "./me-quick";

type G = "meQuickAmway" | "meQuickNewcomer" | "meQuickNon" | "meQuickAll";
/** 切換鈕放不下全名，用短名；選中的那組在下面寫全名。 */
const GROUPS: { key: G; label: string; full: string }[] = [
  { key: "meQuickAmway", label: "事業經營者", full: "安麗事業經營者" },
  { key: "meQuickNewcomer", label: "會員消費者", full: "安麗會員消費者" },
  { key: "meQuickNon", label: "非安麗", full: "非安麗會員" },
  { key: "meQuickAll", label: "訪客", full: "訪客（還沒登入）" },
];
const ALL = ME_TILE_NAMES.map((t) => t.key as string);
/** 存的是前 4 個；面板裡排成完整一列（前 4 個＋其餘照原本順序），用上下箭頭調位置。 */
const fullOrder = (saved: string[]) => [...new Set([...saved.filter((k) => ALL.includes(k)), ...ALL])];

/**
 * 「我」頁工具列「編輯」（超級管理員，杜杜龍 2026-12-15）：替三種身份（＋訪客）各指定前 4 個快捷按鈕的順序。
 * 操作（杜杜龍 2026-12-15 改成上下箭頭）：所有按鈕排成一列，每一列右邊有 ↑ ↓；排在第 1～4 個的就是快捷按鈕，
 * 分隔線以下收在「其他功能」。會員自己按「自訂快捷按鈕」改過的，照他自己的。
 */
export function MeQuickAdminSheet({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const [orig] = useState<Record<G, string[]>>(() => ({
    meQuickAmway: fullOrder(config.app.meQuickAmway),
    meQuickNewcomer: fullOrder(config.app.meQuickNewcomer),
    meQuickNon: fullOrder(config.app.meQuickNon),
    meQuickAll: fullOrder(config.app.meQuickAll),
  }));
  const [v, setV] = useState(orig);
  const [g, setG] = useState<G>("meQuickAmway");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = (x: Record<G, string[]>) => GROUPS.map((k) => x[k.key].slice(0, QUICK_MAX).join(",")).join("|");
  const dirty = top(v) !== top(orig);
  const cur = v[g];
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= cur.length) return;
    const n = [...cur];
    [n[i], n[j]] = [n[j]!, n[i]!];
    setV({ ...v, [g]: n });
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const app = Object.fromEntries(GROUPS.map((k) => [k.key, v[k.key].slice(0, QUICK_MAX)]));
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...app } });
      reload();
      flashText("已儲存");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const name = (k: string) => ME_TILE_NAMES.find((t) => t.key === k)?.label ?? k;
  const arrow = (i: number, d: -1 | 1) => {
    const off = d < 0 ? i === 0 : i === cur.length - 1;
    return (
      <Pressable onPress={() => move(i, d)} disabled={off} accessibilityRole="button" accessibilityLabel={`${name(cur[i]!)} ${d < 0 ? "往上移" : "往下移"}`} style={[styles.arrow, { borderColor: c.border, opacity: off ? 0.3 : 1 }]}>
        <Icon name={d < 0 ? "arrow-up" : "arrow-down"} size={22} color={c.text} />
      </Pressable>
    );
  };
  return (
    <EditSheet title="「我」頁按鈕順序" onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <AppText variant="caption" tone="muted">
        用每一列右邊的 ↑ ↓ 調整順序，排在第 1～{QUICK_MAX} 個的就是「我」頁的快捷按鈕；分隔線以下收在「其他功能」。會員自己按「自訂快捷按鈕」改過的，照他自己的設定。
      </AppText>
      <SegmentTabs options={GROUPS} value={g} onChange={setG} />
      <AppText variant="headline">{GROUPS.find((x) => x.key === g)!.full}</AppText>
      <View>
        {cur.map((k, i) => (
          <View key={k}>
            {i === QUICK_MAX ? (
              <View style={[styles.divider, { borderTopColor: c.border }]}>
                <AppText variant="caption" tone="muted">以下收在「其他功能」</AppText>
              </View>
            ) : null}
            <View style={[styles.row, { borderColor: i < QUICK_MAX ? c.accent : c.border, backgroundColor: i < QUICK_MAX ? c.accentSoft : c.surface }]}>
              <View style={[styles.num, { backgroundColor: i < QUICK_MAX ? c.accent : c.border }]}>
                <AppText variant="caption" style={{ color: i < QUICK_MAX ? "#FFFFFF" : c.text, fontWeight: "800" }}>{i + 1}</AppText>
              </View>
              <AppText variant="body" style={{ flex: 1, fontWeight: i < QUICK_MAX ? "700" : "400" }} numberOfLines={1}>{name(k)}</AppText>
              {arrow(i, -1)}
              {arrow(i, 1)}
            </View>
          </View>
        ))}
      </View>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingLeft: space.sm, paddingRight: space.xs, paddingVertical: space.xs, marginBottom: space.xs },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  arrow: { width: minTouch, height: minTouch, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  divider: { borderTopWidth: 1, borderStyle: "dashed", paddingTop: space.xs, marginTop: space.xs, marginBottom: space.xs, alignItems: "center" },
});
