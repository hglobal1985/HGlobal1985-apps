import { useEffect, useState } from "react";
import { Image, Platform } from "react-native";
import { api, type LineMenuStatus } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";
import { flashText } from "@/ui/flash-notice";

const PRESETS = [7, 14, 30, 60, 90] as const;

/**
 * 設定 › Line儲存櫃 › LINE 收回設定（超級管理員，杜杜龍 2026-12-16）：
 * ①收回期限：LINE「已存好」訊息下面的「收回」鈕、上架課表／EDM 後的「收回上架」鈕，幾天內按都有效（預設 30 天）。
 * ②聊天室下方選單（圖文選單，免費）：系統自動設定的狀態，可按「重新設定選單」。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function LineUndoScreen() {
  const { member } = useSession();
  const { config, reload } = useUiConfig();
  const cur = config.app.lineUndoDays ?? 30;
  const [days, setDays] = useState(cur);
  useEffect(() => setDays(cur), [cur]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const menu = useApi<LineMenuStatus>("/admin/line-menu");
  const dirty = days !== cur;
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, lineUndoDays: days } });
      reload();
      setMsg({ tone: "success", text: `已儲存。LINE 上的「收回」改成 ${days} 天內有效（之前存的也照新的天數算）。` });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setDays(cur);
  useUnsavedPrompt({ dirty, save, discard });
  if (!canUseSuperPage(member, "admin/line-undo")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const redo = async () => {
    try {
      await api("POST", "/admin/line-menu");
      menu.reload();
      flashText("10 分鐘內會重新設定選單");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const m = menu.data;
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section title="收回期限">
        <Card style={{ gap: space.sm }}>
          <AppText tone="muted">LINE 傳來的檔案存好後，回覆下面有「收回」鈕；中心管理者上架課表／EDM 後也有「收回上架」鈕。超過這個天數再按，會請他到儲存櫃或中心頁處理。</AppText>
          <Chips title="常用天數" value={(PRESETS as readonly number[]).includes(days) ? String(days) : null} onChange={(k) => setDays(Number(k))} options={PRESETS.map((d) => ({ key: String(d), label: `${d} 天` }))} />
          <Stepper label="收回期限" hint="1～365 天，預設 30 天" value={days} min={1} max={365} step={1} unit="天" onChange={setDays} />
        </Card>
      </Section>
      <Section title="LINE 聊天室下方選單">
        <Card style={{ gap: space.sm }}>
          <AppText tone="muted">三格：綁定（傳「綁定」）、我的儲存櫃（打開網頁）、小編專區（傳「小編專區」，中心或團隊管理員上傳 EDM／課表）。系統自動設定成所有好友的選單，不用登入 LINE 後台，也不花錢。</AppText>
          <Image source={{ uri: Platform.OS === "web" ? "/line-menu.png" : "https://learn.hglobal1985.com/line-menu.png" }} style={{ width: "100%", aspectRatio: 2500 / 843, borderRadius: 8 }} resizeMode="contain" accessibilityLabel="LINE 選單底圖" />
          {m ? <NoticeBox tone={m.error ? "danger" : m.ok ? "success" : "info"} text={m.error ? `上次設定失敗：${m.error}（6 小時後自動再試，或按下面的按鈕）` : m.ok ? `已設定好（${m.at ? new Date(m.at).toLocaleString("zh-TW") : ""}）` : "等待設定中：10 分鐘內會自動設定好"} /> : null}
          <Button variant="secondary" label="重新設定選單" icon="refresh-outline" onPress={() => void redo()} fullWidth />
        </Card>
      </Section>
    </Screen>
  );
}
