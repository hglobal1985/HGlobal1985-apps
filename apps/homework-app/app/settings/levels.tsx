import { useEffect, useState } from "react";
import { View } from "react-native";
import { DEFAULT_LEVEL_RULES, LEVEL_RULE_LIMITS, levelInfo, levelTitle, type LevelRules, type LevelView } from "@homework/contract";
import { api } from "@/api/client";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { flashText } from "@/ui/flash-notice";
import { NoticeBox } from "@/ui/notice-box";
import { SettingsFooter } from "@/ui/settings-footer";
import { LoadingView } from "@/ui/state-views";
import { useData } from "@/state/session";
import { Btn, Card, Screen, Section, Stepper, T } from "@/kit";

const FIELDS: { key: keyof LevelRules; label: string; hint: string; unit: string }[] = [
  { key: "pointXp", label: "每得 1 分", hint: "班主任評分後，每 1 分換多少經驗", unit: "經驗" },
  { key: "submitXp", label: "每繳交 1 項作業", hint: "送出就算，不用等評分", unit: "經驗" },
  { key: "firstStep", label: "Lv1 升 Lv2 需要", hint: "第一級的升級門檻（越小越容易）", unit: "經驗" },
  { key: "stepGrow", label: "之後每一級多", hint: "每升一級，下一級的門檻多多少（0＝每級一樣）", unit: "經驗" },
];

/** 等級規則（超級管理員）：等級跨課程累積、沒有上限；這裡調整經驗值的算法與升級門檻，所有人立刻套用。 */
export default function LevelRulesPage() {
  const { data, set } = useData<LevelView>("/levels");
  const [v, setV] = useState<LevelRules | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data && !v) setV(data.rules);
  }, [data, v]);
  const dirty = !!data && !!v && JSON.stringify(v) !== JSON.stringify(data.rules);
  const save = async () => {
    if (!v) return false;
    setSaving(true);
    try {
      const r = await api<LevelView>("PUT", "/admin/levels", v);
      set(r);
      setV(r.rules);
      flashText("已儲存，所有人立刻套用");
      return true;
    } catch (e) {
      flashText((e as Error).message || "儲存失敗，請再試一次");
      return false;
    } finally {
      setSaving(false);
    }
  };
  useUnsavedPrompt({ dirty, save, discard: () => data && setV(data.rules) });
  const rules = v ?? DEFAULT_LEVEL_RULES;
  // 預覽：前 12 級的起點經驗，以及「做幾項作業大約到幾級」
  const rows = Array.from({ length: 12 }, (_, i) => {
    const lv = i + 1;
    let xp = 0;
    while (levelInfo(xp, rules).level < lv) xp += 1;
    return { lv, xp };
  });
  return (
    <Screen title="等級規則" footer={data?.canEdit ? <SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => data && setV(data.rules)} /> : undefined}>
      {!data || !v ? (
        <LoadingView />
      ) : (
        <>
          {!data.canEdit ? <NoticeBox tone="warning" text="只有超級管理員可以修改。" /> : null}
          <NoticeBox tone="info" text="等級是所有課程共用、一路累積、沒有上限。經驗值 ＝ 已評分的分數 × 每分經驗 ＋ 已繳交項目數 × 每項經驗。" />
          {FIELDS.map((f) => (
            <Card key={f.key} style={{ gap: 6 }}>
              <T bold>{f.label}</T>
              <T tiny muted>{f.hint}</T>
              <Stepper value={v[f.key]} min={LEVEL_RULE_LIMITS[f.key][0]} max={LEVEL_RULE_LIMITS[f.key][1]} unit={f.unit} onChange={(n) => data.canEdit && setV({ ...v, [f.key]: n })} />
            </Card>
          ))}
          <Btn flex={false} kind="grey" label="還原成建議值（容易升級）" onPress={() => data.canEdit && setV({ ...DEFAULT_LEVEL_RULES })} />
          <Section title="升級預覽" />
          <Card style={{ gap: 4 }}>
            {rows.map((r) => (
              <View key={r.lv} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <T>{`Lv${r.lv}・${levelTitle(r.lv)}`}</T>
                <T muted>{`累積 ${r.xp} 經驗`}</T>
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
