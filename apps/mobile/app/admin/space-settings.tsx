import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { api, cleanSpaceSettings, DEFAULT_SPACE_SETTINGS, SPACE_SETTING_DEFS, type SpaceSettings } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Card, EmptyState, LoadingView, NoticeBox, Screen, SettingsFooter } from "@/ui";

/** 一列「說明在左、數字在右」的欄位（可以填小數）。 */
function NumRow({ title, hint, unit, value, onChange }: { title: string; hint: string; unit: string; value: string; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <AppText style={{ flex: 1, fontWeight: "700" }}>{title}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: c.surface, minHeight: minTouch }}>
          <TextInput {...NO_AUTOFILL} value={value} onChangeText={(t) => onChange(t.replace(/[^\d.]/g, "").slice(0, 6))} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={title} style={[type.body, { width: 64, color: c.text, textAlign: "right", minHeight: minTouch }]} />
          <AppText tone="muted">{unit}</AppText>
        </View>
      </View>
      <AppText variant="caption" tone="muted">{hint}</AppText>
    </View>
  );
}

type Draft = Record<keyof SpaceSettings, string>;
const toDraft = (s: SpaceSettings): Draft => Object.fromEntries(SPACE_SETTING_DEFS.map((d) => [d.key, String(s[d.key])])) as Draft;

/**
 * 設定 › 全站設定 › Line雲端頻道演算法（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：
 * 課程首頁「Line雲端頻道」動態牆怎麼決定先給誰看什麼。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function SpaceSettingsScreen() {
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/space-settings");
  const res = useApi<{ settings: SpaceSettings }>(can ? "/admin/space-settings" : null);
  const saved = res.data?.settings ?? DEFAULT_SPACE_SETTINGS;
  const [draft, setDraft] = useState<Draft>(toDraft(saved));
  useEffect(() => setDraft(toDraft(saved)), [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      const r = await api<{ settings: SpaceSettings }>("PUT", "/admin/space-settings", { settings: cleanSpaceSettings(draft) });
      setDraft(toDraft(r.settings));
      res.reload();
      setMsg({ tone: "success", text: "已儲存，下一次打開Line雲端頻道就照新設定排序。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setDraft(toDraft(saved));
  const reset = () => setDraft(toDraft(DEFAULT_SPACE_SETTINGS));
  useUnsavedPrompt({ dirty, save, discard });
  if (!can) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  if (!res.data) return <LoadingView />;
  const groups = [...new Set(SPACE_SETTING_DEFS.map((d) => d.group))];
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="Line雲端頻道會記下每位會員按讚、收藏、在每則內容停留幾秒，找出他喜歡哪些上傳者、標籤和類型，之後就比較常推給他。沒有紀錄的新會員先看新內容和熱門內容。訪客不記錄。" />
      {groups.map((g) => (
        <Card key={g}>
          <View style={{ gap: space.md }}>
            <AppText style={{ fontWeight: "800" }}>{g}</AppText>
            {SPACE_SETTING_DEFS.filter((d) => d.group === g).map((d) => (
              <NumRow key={d.key} title={d.label} hint={`${d.hint}（可以填 ${d.min}～${d.max}，預設 ${DEFAULT_SPACE_SETTINGS[d.key]}）`} unit={d.unit} value={draft[d.key]} onChange={(v) => setDraft((x) => ({ ...x, [d.key]: v }))} />
            ))}
          </View>
        </Card>
      ))}
      <AppText variant="callout" tone="muted" onPress={reset} accessibilityRole="button" style={{ textAlign: "center", paddingVertical: space.md, textDecorationLine: "underline" }}>
        全部改回預設值（按儲存才生效）
      </AppText>
    </Screen>
  );
}
