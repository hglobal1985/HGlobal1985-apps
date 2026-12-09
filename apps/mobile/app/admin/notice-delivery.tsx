import { useEffect, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, EMAIL_MODES, NOTICE_GROUPS, NOTICE_TYPES, type EmailMode, type NoticeType, type UiConfig } from "@/api/client";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, NoticeBox, Screen, Section, SegmentTabs, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

type App = UiConfig["app"];
const TYPES = Object.keys(NOTICE_TYPES) as NoticeType[];
const MODE_OPTIONS = EMAIL_MODES.map((m) => ({ key: m.key, label: m.label }));

/**
 * 設定 > 通知寄送設定（只有超級管理員；杜杜龍 2026-12-06 通知重新規劃第 3 階段，第 8 題）：
 * ① 每種通知的 Email：立即寄／每日摘要／不寄 ② 夜間勿擾（不推播的時段）③ 每日摘要的時間、早上推播今天的待辦。
 * 存在 AppSettings（emailModes、quietFrom、quietTo、digestHour、taskDigest），一頁一個儲存鈕。
 */
export default function NoticeDeliveryScreen() {
  const { c } = useTheme();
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
      await api("PUT", "/admin/ui-config", { app: { emailModes: next.emailModes, quietFrom: next.quietFrom, quietTo: next.quietTo, digestHour: next.digestHour, taskDigest: next.taskDigest } });
      reload();
      setMsg({ tone: "success", text: "已儲存，立即生效。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsavedPrompt({ dirty, save: () => save(app), discard: () => setApp(config.app) });
  if (!canUseSuperPage(member, "admin/notice-delivery")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;

  const set = <K extends keyof App>(k: K, v: App[K]) => setApp((x) => ({ ...x, [k]: v }));
  const setMode = (t: NoticeType, m: EmailMode) => setApp((x) => ({ ...x, emailModes: { ...x.emailModes, [t]: m } }));
  const quietOn = app.quietFrom !== app.quietTo;
  const digestAt = `${app.digestHour}:30`;
  const toggle = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <AppText variant="body" style={{ fontWeight: "600" }}>
          {label}
        </AppText>
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: c.border, true: c.accent }} thumbColor="#FFFFFF" ios_backgroundColor={c.border} accessibilityLabel={label} />
    </View>
  );

  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void save(app)} onDiscard={() => setApp(config.app)} />}>
      <AppText variant="callout" tone="muted">
        「立即寄」＝每則通知馬上寄一封；「每日摘要」＝每天 {digestAt} 把還沒讀的合併成一封；「不寄」＝只在 App 內與手機推播。會員可以在自己的「通知設定」關掉所有 Email。
      </AppText>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}

      <Section title="① 每種通知的 Email">
        {NOTICE_GROUPS.filter((g) => g.key !== "all").map((g) => (
          <Card key={g.key} style={{ gap: space.md }}>
            <AppText variant="headline">{g.label}</AppText>
            {TYPES.filter((t) => NOTICE_TYPES[t].group === g.key).map((t) => (
              <View key={t} style={{ gap: 6 }}>
                <View>
                  <AppText variant="body" style={{ fontWeight: "700" }}>
                    {NOTICE_TYPES[t].label}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {NOTICE_TYPES[t].desc}
                    {NOTICE_TYPES[t].push ? "" : "（不推播）"}
                  </AppText>
                </View>
                <SegmentTabs options={MODE_OPTIONS} value={app.emailModes[t]} onChange={(m) => setMode(t, m)} />
              </View>
            ))}
          </Card>
        ))}
      </Section>

      <Section title="② 夜間勿擾">
        <Card style={{ gap: space.md }}>
          {toggle("夜間不推播", quietOn ? `${app.quietFrom}:00～${app.quietTo}:00 不推播；時間到了一次補送（同一人有好幾則會合併成一則）。Email 不受影響。` : "關閉：任何時間都立即推播。", quietOn, (v) => setApp((x) => ({ ...x, quietFrom: v ? 22 : 0, quietTo: v ? 8 : 0 })))}
          {quietOn ? (
            <>
              <Stepper label="開始" hint="幾點開始不推播（台灣時間）" value={app.quietFrom} min={0} max={23} step={1} unit=":00" onChange={(v) => set("quietFrom", v === app.quietTo ? (v + 1) % 24 : v)} />
              <Stepper label="結束" hint="幾點恢復推播" value={app.quietTo} min={0} max={23} step={1} unit=":00" onChange={(v) => set("quietTo", v === app.quietFrom ? (v + 1) % 24 : v)} />
            </>
          ) : null}
        </Card>
      </Section>

      <Section title="③ 每日摘要">
        <Card style={{ gap: space.md }}>
          <Stepper label="摘要時間" hint="每天這時候寄出「每日摘要」信（台灣時間）" value={app.digestHour} min={5} max={20} step={1} unit=":30" onChange={(v) => set("digestHour", v)} />
          {toggle("早上推播今天的待辦", `每天 ${digestAt} 推播一則「今天有幾件待辦」給有待辦的窗口、會長與總部。`, app.taskDigest, (v) => set("taskDigest", v))}
          {quietOn && (app.quietFrom < app.quietTo ? app.digestHour >= app.quietFrom && app.digestHour < app.quietTo : app.digestHour >= app.quietFrom || app.digestHour < app.quietTo) ? (
            <NoticeBox tone="warning" text={`摘要時間在夜間勿擾時段內：推播會延到 ${app.quietTo}:00 才送出（Email 照常寄）。`} />
          ) : null}
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
});
