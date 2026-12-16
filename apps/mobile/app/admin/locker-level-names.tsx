import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, LOCKER_LEVELS, lockerLevelDefaultTitle, type LockerLevel } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Card, EmptyState, Field, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";

const ICON: Record<LockerLevel, string> = { public: "🌏", link: "🔗", team: "👥", platinum: "🎖️", private: "🔒" };

/**
 * 設定 › Line儲存櫃 › 誰看得到的名稱（超級管理員，杜杜龍 2026-12-16）：
 * 五種權限的名稱可以自訂（最多 12 個字，空白＝預設名稱）。LINE 上傳成功卡片、App 的「誰看得到」面板與檔案標示一起換。
 * 只改名稱，不改誰看得到的規則。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LockerLevelNamesScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const { config, reload } = useUiConfig();
  const pick = (): Record<LockerLevel, string> => Object.fromEntries(LOCKER_LEVELS.map((l) => [l, config.app.lockerLevelTitles?.[l] ?? ""])) as Record<LockerLevel, string>;
  const [v, setV] = useState(pick);
  useEffect(() => setV(pick()), [JSON.stringify(config.app.lockerLevelTitles)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick());
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      const titles = Object.fromEntries(LOCKER_LEVELS.map((l) => [l, v[l].trim()]).filter(([, t]) => t));
      await api("PUT", "/admin/ui-config", { app: { ...config.app, lockerLevelTitles: titles } });
      reload();
      setMsg({ tone: "success", text: "已儲存。LINE 卡片與 App 馬上用新的名稱。" });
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
  if (!canUseSuperPage(member, "admin/locker-level-names")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section title="五種權限的名稱">
        <Card>
          <NoticeBox text="只改名稱，誰看得到的規則不變。留空白＝用預設名稱；最多 12 個字。" />
          {LOCKER_LEVELS.map((l, i) => (
            <View key={l} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.border, paddingTop: i ? space.xs : 0 }}>
              <Field label={`${ICON[l]} 預設：${lockerLevelDefaultTitle(l)}`} value={v[l]} placeholder={lockerLevelDefaultTitle(l)} onChange={(t) => setV({ ...v, [l]: t.slice(0, 12) })} />
            </View>
          ))}
          <AppText tone="muted">「我的團隊上線下線」是預設選項（LINE 卡片上四個按鈕長得一樣，沒按就是它）。「寰宇白金以上」是寰宇創辦人專屬，LINE 卡片不列出（創辦人的卡片只顯示這個名稱）。</AppText>
        </Card>
      </Section>
    </Screen>
  );
}
