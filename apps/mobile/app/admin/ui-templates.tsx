import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api, CLASSIC, skinOf, SURFACES, UI_TEMPLATES, type SkinChoice } from "@/api/client";
import { putSkins, useSkinChoice } from "@/features/flags/use-feature";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SegmentTabs } from "@/ui/segment-tabs";

/** 模板的小縮圖：左邊原本的清單卡片、右邊新款的彩色格子。 */
function Sample({ bloom }: { bloom: boolean }) {
  const { c } = useTheme();
  const box = { width: 96, height: 128, borderRadius: 14, padding: 9, gap: 5, borderWidth: 1, borderColor: c.border, overflow: "hidden" } as const;
  if (!bloom)
    return (
      <View style={[box, { backgroundColor: c.background }]}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ height: 22, borderRadius: 5, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, justifyContent: "center", paddingHorizontal: 5 }}><View style={{ height: 5, borderRadius: 3, width: `${80 - i * 15}%`, backgroundColor: c.accent }} /></View>)}
      </View>
    );
  const COLORS = ["#F2A31B", "#0E9F6E", "#2F6BEB", "#2F6BEB", "#8A5CF0"];
  return (
    <View style={[box, { backgroundColor: "#FBFAF7" }]}>
      {COLORS.map((x, y) => <View key={y} style={{ flexDirection: "row", gap: 4 }}>{COLORS.map((_, i) => <View key={i} style={{ flex: 1, aspectRatio: 1, borderRadius: 4, backgroundColor: x }} />)}</View>)}
      <View style={{ flex: 1, borderRadius: 999, backgroundColor: "#16201B", marginTop: 2 }} />
    </View>
  );
}

/**
 * 設定 › 全站設定 › 介面樣式（一鍵更換介面，杜杜龍 2026-12-22；規範見 docs/rules/ui-templates.md）：
 * ① 模板：一次換掉所有支援的畫面；② 個別畫面：只換那一頁。按了馬上生效（所有看得到那些畫面的人一起換），只換長相、不動資料。
 */
export default function UiTemplatesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const now = useSkinChoice();
  const [busy, setBusy] = useState(false);
  if (!canUseSuperPage(member, "admin/ui-templates")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  const save = async (next: SkinChoice, done: string) => {
    setBusy(true);
    putSkins(next); // 馬上換，失敗再換回來
    try {
      const r = await api<{ skins: SkinChoice }>("PUT", "/admin/ui-skins", next);
      putSkins(r.skins);
      flashText(done);
    } catch (e) {
      putSkins(now);
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={false}>
      <AppText tone="muted">只換外觀，資料、設定和功能都不變；隨時可以換回來。</AppText>
      {UI_TEMPLATES.map((t) => {
        const on = now.template === t.key && !Object.keys(now.only).length;
        return (
          <Pressable key={t.key} accessibilityRole="button" accessibilityLabel={`換成${t.name}`} aria-pressed={on} disabled={busy || on} onPress={() => void save({ template: t.key, only: {} }, `已換成「${t.name}」`)} style={{ flexDirection: "row", gap: space.md, alignItems: "center", padding: space.md, borderRadius: radius.lg, borderWidth: on ? 3 : 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface }}>
            <Sample bloom={t.key !== CLASSIC} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <AppText variant="title">{t.name}</AppText>
              <AppText tone="muted">{t.note}</AppText>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: minTouch }}>
                <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={24} color={on ? c.accentText : c.textMuted} />
                <AppText style={{ fontWeight: "700" }} tone={on ? "accent" : undefined}>{on ? "使用中" : "全部換成這款"}</AppText>
              </View>
            </View>
          </Pressable>
        );
      })}
      <AppText variant="title">個別畫面</AppText>
      <AppText tone="muted">也可以只換某一個畫面，其他的不動。</AppText>
      {SURFACES.map((s) => {
        const cur = skinOf(now, s.key);
        const def = s.skins.find((x) => x.key === cur)!;
        return (
          <Card key={s.key}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <AppText variant="headline" style={{ flex: 1 }}>{s.name}</AppText>
              <Button label="去看看" variant="secondary" onPress={() => router.push(s.route as never)} />
            </View>
            <SegmentTabs options={s.skins.map((x) => ({ key: x.key, label: x.trial ? `${x.name}（試用）` : x.name }))} value={cur} onChange={(v) => void save({ ...now, only: { ...now.only, [s.key]: v } }, "已更換")} />
            <AppText variant="caption" tone="muted">{def.note}</AppText>
          </Card>
        );
      })}
      <AppText variant="caption" tone="muted">新款畫面萬一出錯，會自動改用原本樣式。之後做的新介面，也會加到這一頁讓你一鍵切換。</AppText>
    </Screen>
  );
}
