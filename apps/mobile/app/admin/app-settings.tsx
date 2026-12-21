import { useEffect, useState } from "react";
import { canUseSuperPage } from "@/features/perm/access";
import { api, DEFAULT_APP_SETTINGS, type UiConfig } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { AppText, Button, Card, EmptyState, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

type App = UiConfig["app"];

/**
 * 設定 > APP 數值設定（只有超級管理員）：把整個 APP 會用到的數值與規則集中在這一頁調整——
 * ① 首頁「推薦課程」的規則 ② 首頁兩個區塊的自動輪播秒數（公告跑馬燈秒數 2026-12-15 移除，固定用預設值；首頁公告只在首頁點跑馬燈管理） ① 其他全站數值（「新」標籤天數、改播倒數、圖片背景模糊強度）② 學習紀錄（開始學習、自動完成的播放比例、進度回報間隔）。
 * 存檔後所有人重新開啟 APP 就會套用；新增任何新的全站數值，也一律放在這一頁（contract.ts AppSettings）。
 */
export default function AppSettingsScreen() {
  const { member } = useSession();
  const { config, reload } = useUiConfig();
  const [app, setApp] = useState<App>(config.app);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => setApp(config.app), [config.app]);
  const dirty = JSON.stringify(app) !== JSON.stringify(config.app);
  const save = async (next: App): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: next });
      reload();
      setMsg({ tone: "success", text: "已儲存。所有人重新開啟 APP 後套用。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsavedPrompt({ dirty, save: () => save(app), discard: () => setApp(config.app) });
  if (!canUseSuperPage(member, "admin/app-settings")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;

  const set = <K extends keyof App>(k: K, v: App[K]) => setApp((x) => ({ ...x, [k]: v }));
  const restore = async () => {
    if (!(await confirmSheet({ title: "還原預設值", message: "全部數值與規則會改回出廠預設，確定嗎？", confirmLabel: "還原", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    setApp(DEFAULT_APP_SETTINGS); // 只改畫面上的草稿，要按下方「儲存」才生效
  };

  // 數字設定：一律用共用的 Stepper（名稱在上、加減鈕在下，手機字大也不會擠；杜杜龍 2026-12-10）。
  const stepper = (label: string, hint: string, value: number, min: number, max: number, onChange: (v: number) => void, unit = " 秒", zero?: string, step = 1) => (
    <Stepper label={label} hint={hint} value={value} min={min} max={max} step={step} unit={unit} zero={zero} onChange={onChange} />
  );

  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void save(app)} onDiscard={() => setApp(config.app)} />}>
      <AppText variant="callout" tone="muted">
        整個 APP 的數值與規則集中在這裡調整。改完按最下面的「儲存」，所有人重新開啟 APP 後套用。
      </AppText>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}

      <Section fold title="① 其他全站數值">
        <Card>
          {stepper("課程「新」標籤", "課程建立幾天內，分類下拉顯示「新」", app.freshDays, 1, 90, (v) => set("freshDays", v), " 天")}
          {stepper("圖片「完整顯示」背景模糊", "合成封面時背景的模糊強度，數字越大越模糊（建議 12～24）", app.blurStrength, 4, 40, (v) => set("blurStrength", v), "")}
        </Card>
      </Section>

      <Section fold title="② 學習紀錄">
        <Card>
          {stepper("開始學習的播放比例", "播放超過這個比例，這門課就列入學員的「學習中」（已開通的課程本來就會列入）", app.learnStartPct, 1, 50, (v) => set("learnStartPct", v), "%")}
          {stepper("自動完成的播放比例", "播放超過這個比例（或播到結尾），自動標記這一堂完成；一定要大於上面的比例", app.learnDonePct, 50, 100, (v) => set("learnDonePct", v), "%")}
          {stepper("進度回報的最短間隔", "播放進度每前進 1%、且距離上次回報超過幾秒，才回報一次（影響「學習中」進度條更新的頻率）", app.watchReportSec, 5, 120, (v) => set("watchReportSec", v))}
          <AppText variant="caption" tone="muted">
            只影響之後的播放，已經記錄的進度不會重算。
          </AppText>
        </Card>
      </Section>


      <AppText variant="caption" tone="muted">
        按「全部改回出廠預設」只會改畫面上的數字，要再按下方「儲存」才生效。
      </AppText>
      <Button variant="secondary" label="全部改回出廠預設" icon="refresh-outline" disabled={busy} onPress={restore} fullWidth />
    </Screen>
  );
}

