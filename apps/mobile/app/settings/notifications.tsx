import { trackFeature } from "@/lib/feature-track";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { PushCard } from "@/features/push-switch";
import { Switch, View } from "react-native";
import { api, NOTICE_TYPES, type EmailMode, type NoticeType, type NotificationSettings } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { AppText, Button, Card, EmptyState, ErrorView, Field, InstallCard, LoadingView, NoticeBox, Screen, Section } from "@/ui";

/** 通知種類依 Email 寄送方式分組（給會員看，由超級管理員在「通知寄送設定」統一設定）。 */
const byMode = (modes: Record<NoticeType, EmailMode>, m: EmailMode) =>
  (Object.keys(NOTICE_TYPES) as NoticeType[]).filter((t) => modes[t] === m).map((t) => NOTICE_TYPES[t].label).join("、");

/**
 * 通知設定（杜杜龍 2026-12-06 通知重新規劃第 3 階段簡化）：手機推播（這支裝置）＋Email（信箱與一個總開關）。
 * 每種通知怎麼寄（立即寄／每日摘要／不寄）、夜間勿擾由超級管理員統一設定，這裡只顯示說明；舊的逐項 Email 開關已移除。
 * Email 是會員中心「聯絡信箱」的同一個欄位，這裡改就是改會員中心。
 */
export default function NotificationSettingsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const app = useUiConfig().config.app;
  const { data, error, reload } = useApi<NotificationSettings>(member ? "/me/notification-settings" : null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (data) setEmail(data.email ?? "");
  }, [data]);
  if (!member) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="請先登入" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await api<NotificationSettings>("PUT", "/me/notification-settings", body);
      trackFeature("notify_settings");
      setMsg({ text: done, ok: true });
      reload();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "儲存失敗，請稍後再試", ok: false });
    }
    setBusy(false);
  };
  const changed = email.trim().toLowerCase() !== (data.email ?? "");

  return (
    <Screen header={false}>
      <Section title="通知方式">
        {/* 手機推播放最前面（杜杜龍 2026-11-18）；推播一律全收，不能逐項關閉 */}
        <PushCard />
        <InstallCard />
        <Card>
          <AppText variant="headline">站內通知</AppText>
          <AppText tone="muted">一定會收到，在「通知」分頁查看。</AppText>
        </Card>
        <Card>
          <AppText variant="headline">Email 通知</AppText>
          {!data.emailReady ? <NoticeBox text="Email 通知尚未開放，之後開放時會依你的設定寄出。" /> : null}
          <Field
            label="聯絡信箱"
            value={email}
            onChange={setEmail}
            placeholder="name@example.com"
            hint={data.source === "central" ? "這和會員中心的「聯絡信箱」是同一個欄位，在這裡修改會同步更新會員中心，不影響登入。" : "測試帳號的信箱只存在本 App。"}
          />
          <Button label="儲存信箱" disabled={busy || !changed} onPress={() => save({ email: email.trim() || null }, email.trim() ? "已儲存信箱" : "已清除信箱")} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 48 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="body" style={{ fontWeight: "600" }}>
                寄 Email 給我
              </AppText>
              <AppText variant="caption" tone="muted">
                {data.notifyEmail ? "開啟：有通知時也會寄到信箱" : "關閉：只在 App 內通知"}
              </AppText>
            </View>
            <Switch
              value={data.notifyEmail}
              disabled={busy}
              onValueChange={(v) => save({ notifyEmail: v }, v ? "已開啟 Email 通知" : "已關閉 Email 通知")}
              trackColor={{ false: c.border, true: c.accent }}
              thumbColor="#FFFFFF"
              ios_backgroundColor={c.border}
              accessibilityLabel="Email 通知開關"
            />
          </View>
          {!data.email ? <AppText variant="caption" tone="muted">還沒有信箱，所以目前不會寄 Email。</AppText> : null}
        </Card>
        <Card style={{ gap: 6 }}>
          <AppText variant="headline">什麼時候收到</AppText>
          {[
            { title: "立即寄 Email", list: byMode(app.emailModes, "now") },
            { title: `每日摘要（每天 ${app.digestHour}:30，只寄還沒讀的）`, list: byMode(app.emailModes, "digest") },
            { title: "只在 App 內與手機推播", list: byMode(app.emailModes, "off") },
          ]
            .filter((x) => x.list)
            .map((x) => (
              <View key={x.title}>
                <AppText variant="body" style={{ fontWeight: "700" }}>
                  {x.title}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {x.list}
                </AppText>
              </View>
            ))}
          <AppText variant="caption" tone="muted">
            {app.quietFrom !== app.quietTo ? `夜間勿擾：晚上 ${app.quietFrom}:00～早上 ${app.quietTo}:00 不推播，時間到了一次補送。` : "手機推播任何時間都會立即送出。"}
            由總部統一設定。
          </AppText>
          {member.titles.includes("超級管理員") ? <Button variant="secondary" label="修改通知寄送設定" icon="options-outline" onPress={() => router.push("/admin/notice-delivery")} /> : null}
        </Card>
      </Section>
      {msg ? <NoticeBox text={msg.text} tone={msg.ok ? "success" : "danger"} /> : null}
      <Section title="發送紀錄">
        <Card onPress={() => router.push("/settings/notice-log")} accessibilityLabel="查看發送紀錄">
          <AppText variant="headline">我發出的通知</AppText>
          <AppText tone="muted">上架課程、新增教材、發布公告時通知了多少人（不再另外通知你自己）。</AppText>
        </Card>
      </Section>
    </Screen>
  );
}
