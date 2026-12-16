import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, LOCKER_LEVEL_MAX } from "@/api/client";
import { levelBonusRows, levelBonusSum, QuotaTable } from "@/features/locker/locker-quota";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

/**
 * 設定 › Line儲存櫃 › 年資容量獎勵（超級管理員，杜杜龍 2026-12-16）：
 * 「首次達到第 N 級可獲得＋多少 GB」，每一級各自設定（不是區間），一級一級累加到獎銜容量上；預設每升一級＋2GB。
 * 年資等級＝加入安麗的整數年資（頭像右下角的數字）。不限容量的獎銜不另外加。
 * 上方「全部設成」可一次把每一級改成同一個值；每一列右邊顯示累計。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LockerLevelBonusScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const pick = () => Array.from({ length: LOCKER_LEVEL_MAX }, (_, i) => config.app.lockerLevelBonus?.[i] ?? 0);
  const [v, setV] = useState(pick);
  useEffect(() => setV(pick()), [JSON.stringify(config.app.lockerLevelBonus)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [all, setAll] = useState(2);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick());
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, lockerLevelBonus: v } });
      reload();
      setMsg({ tone: "success", text: "已儲存。會員的儲存櫃容量馬上照新的年資獎勵計算。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setV(pick());
  useUnsavedPrompt({ dirty, save, discard });
  if (!canUseSuperPage(member, "admin/locker-level-bonus")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const summary = levelBonusRows(v);
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section title="會員看到的樣子">
        <Card style={{ gap: space.sm }}>
          <AppText tone="muted">會員在「儲存櫃設定」看到這張表（存檔前就會跟著你的修改變化）。</AppText>
          {summary.length ? <QuotaTable rows={summary} /> : <AppText tone="muted">目前每一級都是 0，沒有年資獎勵。</AppText>}
        </Card>
      </Section>
      <Section title="一次設定全部等級">
        <Card>
          <Stepper label="每一級都設成" value={all} min={0} max={100} unit="GB" onChange={setAll} />
          <Button variant="secondary" label={`把第 1～${LOCKER_LEVEL_MAX} 級全部改成＋${all}GB`} onPress={() => setV(v.map(() => all))} />
        </Card>
      </Section>
      <Section title="每一級的容量獎勵">
        <Card>
          <NoticeBox text="會員「首次達到」這個等級就加上這裡的容量，一級一級累加到獎銜容量上（例如每級＋2GB，第 5 級就是＋10GB）。年資等級＝加入安麗的整數年資，也就是頭像右下角的數字。獎銜容量設成不限的會員不另外加。" />
          {v.map((gb, i) => (
            <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.border, paddingTop: i ? space.xs : 0 }}>
              <Stepper label={`首次達到第 ${i + 1} 級`} hint={`累計＋${levelBonusSum(v, i + 1)}GB`} value={gb} min={0} max={100} unit="GB" onChange={(n) => setV(v.map((x, k) => (k === i ? n : x)))} />
            </View>
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
