import { trackFeature } from "@/lib/feature-track";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { PushCard } from "@/features/push-switch";
import { Switch, View } from "react-native";
import { api, NOTICE_KINDS, type NotificationSettings } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText, Button, Card, EmptyState, ErrorView, Field, InstallCard, LoadingView, NoticeBox, Screen, Section } from "@/ui";

/** 通知設定：Email 是會員中心「聯絡信箱」的同一個欄位，這裡改就是改會員中心。 */
export default function NotificationSettingsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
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
          <View style={{ gap: 4, opacity: data.notifyEmail ? 1 : 0.5 }}>
            <AppText variant="headline">哪些情況要寄 Email</AppText>
            <AppText variant="caption" tone="muted">
              預設只寄「付費課程相關的審核通知」，其他想收到再打開。（手機推播不受這裡影響，所有通知都會推播。）
            </AppText>
            {NOTICE_KINDS.map((k) => (
              <View key={k.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="body" style={{ fontWeight: "600" }}>
                    {k.label}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {k.desc}
                  </AppText>
                </View>
                <Switch
                  value={!!data.emailKinds?.[k.key]}
                  disabled={busy || !data.notifyEmail}
                  onValueChange={(v) => save({ emailKinds: { [k.key]: v } }, v ? `已開啟「${k.label}」的 Email` : `已關閉「${k.label}」的 Email`)}
                  trackColor={{ false: c.border, true: c.accent }}
                  thumbColor="#FFFFFF"
                  ios_backgroundColor={c.border}
                  accessibilityLabel={`${k.label} Email 通知開關`}
                />
              </View>
            ))}
          </View>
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
