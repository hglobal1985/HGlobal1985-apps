import { useEffect, useState } from "react";
import { COIN_RULE_MAX, type CoinRules, type CoinRulesView } from "@homework/contract";
import { api } from "@/api/client";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { flashText } from "@/ui/flash-notice";
import { NoticeBox } from "@/ui/notice-box";
import { SettingsFooter } from "@/ui/settings-footer";
import { LoadingView } from "@/ui/state-views";
import { useData } from "@/state/session";
import { Btn, Card, Screen, Section, Stepper, T } from "@/kit";

/** 金幣獎勵（超級管理員）：每次繳交得幾枚、各任務完成後領幾枚；調整後所有人立刻套用，已入帳的不變。 */
export default function CoinRulesPage() {
  const { data, set } = useData<CoinRulesView>("/coin-rules");
  const [v, setV] = useState<CoinRules | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data && !v) setV(data.rules);
  }, [data, v]);
  const dirty = !!data && !!v && JSON.stringify(v) !== JSON.stringify(data.rules);
  const save = async () => {
    if (!v) return false;
    setSaving(true);
    try {
      const r = await api<CoinRulesView>("PUT", "/admin/coin-rules", v);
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
  return (
    <Screen title="金幣獎勵" footer={data?.canEdit ? <SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => data && setV(data.rules)} /> : undefined}>
      {!data || !v ? (
        <LoadingView />
      ) : (
        <>
          {!data.canEdit ? <NoticeBox tone="warning" text="只有超級管理員可以修改。" /> : null}
          <NoticeBox tone="info" text="課程結束的個人總成績＝這門課程獲得的金幣（繳交加任務）。已經入帳的金幣不會被改動，只影響之後得到的。" />
          <Card style={{ gap: 6 }}>
            <T bold>每完成一次作業繳交</T>
            <T tiny muted>送出就自動入帳，每個作業項目只算一次（0＝不給）</T>
            <Stepper value={v.submit} min={0} max={COIN_RULE_MAX} unit="金幣" onChange={(n) => data.canEdit && setV({ ...v, submit: n })} />
          </Card>
          <Section title="任務獎勵" />
          {data.tasks.map((t) => (
            <Card key={t.id} style={{ gap: 6 }}>
              <T bold>{t.title}</T>
              <T tiny muted>{t.note}</T>
              <Stepper value={v.tasks[t.id] ?? 0} min={0} max={COIN_RULE_MAX} unit="金幣" onChange={(n) => data.canEdit && setV({ ...v, tasks: { ...v.tasks, [t.id]: n } })} />
            </Card>
          ))}
          <Section title="全站任務獎勵（不用加入課程）" />
          {data.globalTasks.map((t) => (
            <Card key={t.id} style={{ gap: 6 }}>
              <T bold>{t.title}</T>
              <T tiny muted>{t.note}</T>
              <Stepper value={v.tasks[t.id] ?? 0} min={0} max={COIN_RULE_MAX} unit="金幣" onChange={(n) => data.canEdit && setV({ ...v, tasks: { ...v.tasks, [t.id]: n } })} />
            </Card>
          ))}
          <Btn flex={false} kind="grey" label="還原成建議值" onPress={() => data.canEdit && setV({ ...data.defaults, tasks: { ...data.defaults.tasks } })} />
        </>
      )}
    </Screen>
  );
}
