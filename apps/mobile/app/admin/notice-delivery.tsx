import { useEffect, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, EMAIL_MODES, NOTICE_GROUPS, NOTICE_TYPES, RING_MODES, type EmailMode, type NoticeType, type RingMode, type UiConfig } from "@/api/client";
import { DeliveryHealth } from "@/features/notices/delivery-health";
import { MonthlyTools } from "@/features/notices/monthly-card";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { TEXT_SCALE } from "@/theme/ui-scale";
import { minTouch, space } from "@/theme/tokens";
import { AppText, Card, EmptyState, NoticeBox, Screen, Section, SegmentTabs, SettingsFooter } from "@/ui";
import { Stepper } from "@/ui/stepper";

type App = UiConfig["app"];
const TYPES = (Object.keys(NOTICE_TYPES) as NoticeType[]).filter((t) => !NOTICE_TYPES[t].old);
const MAIL_OPTIONS = EMAIL_MODES.map((m) => ({ key: m.key, label: m.label }));
const RING_OPTIONS = RING_MODES.map((m) => ({ key: m.key, label: m.label }));

/**
 * 設定 > 通知寄送設定（只有超級管理員；杜杜龍 2026-12-06，2026-12-23 全面優化）：
 * 最近 7 天送達狀況 ① 每種通知：手機怎麼響（馬上響／白天才響／不響）、要不要寄 Email ② 不打擾的時段 ③ 每天一封與待辦提醒 ④ 每月學習報告。
 * 存在 AppSettings（pushModes、mailModes、quietFrom、quietTo、nightFrom、digestHour、taskDigest、monthlyReport），一頁一個儲存鈕。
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
      await api("PUT", "/admin/ui-config", { app: { pushModes: next.pushModes, mailModes: next.mailModes, quietFrom: next.quietFrom, quietTo: next.quietTo, nightFrom: next.nightFrom, digestHour: next.digestHour, taskDigest: next.taskDigest, monthlyReport: next.monthlyReport } });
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
  const setMail = (t: NoticeType, m: EmailMode) => setApp((x) => ({ ...x, mailModes: { ...x.mailModes, [t]: m } }));
  const setRing = (t: NoticeType, m: RingMode) => setApp((x) => ({ ...x, pushModes: { ...x.pushModes, [t]: m } }));
  const setMonthly = (v: Partial<App["monthlyReport"]>) => setApp((x) => ({ ...x, monthlyReport: { ...x.monthlyReport, ...v } }));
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
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Section title="手機通知送達狀況">
        <DeliveryHealth />
      </Section>

      <Section title="① 每種通知怎麼提醒">
        <AppText variant="callout" tone="muted">
          每種通知都會出現在 App 裡的「AI助理」。這裡決定手機要不要響、要不要寄信。聊天訊息隨時都會響，不在這裡設定。
        </AppText>
        {NOTICE_GROUPS.filter((g) => g.key !== "all").map((g) => (
          <Card key={g.key} style={{ gap: space.lg }}>
            <AppText variant="headline">{g.label}</AppText>
            {TYPES.filter((t) => NOTICE_TYPES[t].group === g.key).map((t) => (
              <View key={t} style={{ gap: 6 }}>
                <View>
                  <AppText variant="body" style={{ fontWeight: "700" }}>
                    {NOTICE_TYPES[t].label}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {NOTICE_TYPES[t].desc}
                  </AppText>
                </View>
                <View style={styles.pick}>
                  <AppText variant="callout" numberOfLines={1} style={styles.pickName}>
                    手機
                  </AppText>
                  <View style={{ flex: 1 }}>
                    <SegmentTabs options={NOTICE_TYPES[t].push ? RING_OPTIONS : RING_OPTIONS.map((o) => (o.key === "off" ? o : { ...o, off: "這種通知固定不響手機" }))} value={NOTICE_TYPES[t].push ? app.pushModes[t] : "off"} onChange={(m) => setRing(t, m)} />
                  </View>
                </View>
                <View style={styles.pick}>
                  <AppText variant="callout" numberOfLines={1} style={styles.pickName}>
                    Email
                  </AppText>
                  <View style={{ flex: 1 }}>
                    <SegmentTabs options={MAIL_OPTIONS} value={app.mailModes[t]} onChange={(m) => setMail(t, m)} />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        ))}
      </Section>

      <Section title="② 不打擾的時段">
        <Card style={{ gap: space.md }}>
          {toggle("晚上不響", quietOn ? `「白天才響」的通知 ${app.quietFrom}:00～${app.quietTo}:00 不響，早上一次補送（好幾則會合併成一則）。` : "關閉：任何時間都會響。", quietOn, (v) => setApp((x) => ({ ...x, quietFrom: v ? 22 : 0, quietTo: v ? 8 : 0, nightFrom: v ? 22 : 0 })))}
          {quietOn ? (
            <>
              <Stepper label="白天才響的：幾點開始不響" value={app.quietFrom} min={0} max={23} step={1} unit=":00" onChange={(v) => set("quietFrom", v === app.quietTo ? (v + 1) % 24 : v)} />
              <Stepper label="馬上響的：幾點開始不響" hint="重要通知可以晚一點才停" value={app.nightFrom} min={0} max={23} step={1} unit=":00" onChange={(v) => set("nightFrom", v === app.quietTo ? (v + 1) % 24 : v)} />
              <Stepper label="早上幾點恢復" value={app.quietTo} min={0} max={23} step={1} unit=":00" onChange={(v) => set("quietTo", v === app.quietFrom ? (v + 1) % 24 : v)} />
            </>
          ) : null}
        </Card>
      </Section>

      <Section title="③ 每天一封、待辦提醒">
        <Card style={{ gap: space.md }}>
          <Stepper label="每天幾點寄" hint="選「每天一封」的通知，還沒看過的合併成一封" value={app.digestHour} min={5} max={20} step={1} unit=":30" onChange={(v) => set("digestHour", v)} />
          {toggle("提醒還沒處理的待辦", `有待辦放超過一天沒處理時，${digestAt} 提醒負責的人；同一件三天內只提醒一次。`, app.taskDigest, (v) => set("taskDigest", v))}
        </Card>
      </Section>

      <Section title="④ 每月學習報告">
        <Card style={{ gap: space.md }}>
          {toggle("每個月寄一封學習報告", "內容是他自己的學習進度、本站這個月的成長，以及照他的身分和短影音喜好推薦的影片。會員可以自己關掉。", app.monthlyReport.on, (v) => setMonthly({ on: v }))}
          {app.monthlyReport.on ? (
            <>
              <Stepper label="每月幾號寄" value={app.monthlyReport.day} min={1} max={28} step={1} unit=" 號" onChange={(v) => setMonthly({ day: v })} />
              <Stepper label="幾點開始寄" hint="一分鐘寄 20 封，早上 9 點到晚上 9 點之間寄" value={app.monthlyReport.hour} min={9} max={20} step={1} unit=":00" onChange={(v) => setMonthly({ hour: v })} />
            </>
          ) : null}
          <MonthlyTools />
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  pick: { flexDirection: "row", alignItems: "center", gap: space.sm },
  pickName: { width: Math.round(48 * TEXT_SCALE), fontWeight: "700" },
});
