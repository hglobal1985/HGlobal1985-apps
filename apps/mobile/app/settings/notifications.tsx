import { trackFeature } from "@/lib/feature-track";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { PushCard } from "@/features/push-switch";
import { Switch, View } from "react-native";
import { api, NOTICE_TYPES, type NoticeType, type NotificationSettings, type PushDevice } from "@/api/client";
import { dateTime } from "@/features/format";
import { thisDeviceId } from "@/lib/web-push";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Field, InstallCard, LoadingView, NoticeBox, Screen, Section } from "@/ui";

const TYPES = (Object.keys(NOTICE_TYPES) as NoticeType[]).filter((t) => !NOTICE_TYPES[t].old && t !== "watch");
/** 某一種設定值的通知有哪些（給會員看，由超級管理員在「通知寄送設定」統一設定）。 */
const names = <T extends string>(modes: Record<NoticeType, T>, staff: boolean, pick: (m: T) => boolean) =>
  TYPES.filter((t) => pick(modes[t]) && (staff || !NOTICE_TYPES[t].staff)).map((t) => NOTICE_TYPES[t].label).join("、");

/** 我的裝置（杜杜龍 2026-12-23）：這個帳號有哪幾支裝置會收到通知、最近一次真的送達是什麼時候；不用的可以移除。 */
function MyDevices({ tick }: { tick: number }) {
  const { c } = useTheme();
  const { data, reload } = useApi<PushDevice[]>("/push/devices");
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    if (tick) reload();
    void thisDeviceId().then(setMine);
  }, [tick, reload]);
  if (!data?.length) return null;
  const drop = (d: PushDevice) =>
    void api("DELETE", `/push/devices/${d.id}`)
      .then(reload)
      .catch(() => reload());
  return (
    <Card style={{ gap: 4 }}>
      <AppText variant="headline">會收到通知的裝置（{data.length}）</AppText>
      {data.map((d) => (
        <View key={d.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: minTouch + 8, borderTopWidth: 1, borderTopColor: c.border }}>
          <View style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}>
            <AppText variant="body" style={{ fontWeight: "700" }}>
              {d.name}
              {d.id === mine ? "（這一台）" : ""}
            </AppText>
            <AppText variant="caption" tone={d.failures >= 3 ? "danger" : "muted"}>
              {d.failures >= 3 ? "最近都送不進去，請在那支裝置打開 App 一次" : d.lastOkAt ? `最近送達：${dateTime(d.lastOkAt)}` : `${dateTime(d.createdAt)} 登記，還沒送過`}
            </AppText>
          </View>
          {d.id === mine ? null : <Button variant="secondary" label="移除" onPress={() => drop(d)} />}
        </View>
      ))}
    </Card>
  );
}

/**
 * 通知設定（杜杜龍 2026-12-06 通知重新規劃；2026-12-23 全面優化）：手機通知（這支裝置的開關、測試、我的裝置）＋Email（信箱、重要通知、每月學習報告）。
 * 每種通知怎麼響、要不要寄信由超級管理員統一設定，這裡只顯示說明。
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
  const [tick, setTick] = useState(0);
  const again = useCallback(() => setTick((n) => n + 1), []);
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
  const toggle = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void, off = false) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 56, opacity: off ? 0.45 : 1 }}>
      <View style={{ flex: 1 }}>
        <AppText variant="body" style={{ fontWeight: "700" }}>
          {label}
        </AppText>
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      </View>
      <Switch value={value} disabled={busy || off} onValueChange={onChange} trackColor={{ false: c.border, true: c.accent }} thumbColor="#FFFFFF" ios_backgroundColor={c.border} accessibilityLabel={`${label}開關`} />
    </View>
  );
  const quiet = app.quietFrom !== app.quietTo;
  const staff = member.titles.length > 0; // 有職務的人才會收到待辦、課表上傳提醒這類管理通知
  const rows = [
    { title: "馬上響", note: "聊天訊息隨時都會響。", list: names(app.pushModes, staff, (m) => m === "now") },
    { title: "白天才響", note: quiet ? `晚上 ${app.quietFrom}:00～早上 ${app.quietTo}:00 不響，早上一次補送。` : "", list: names(app.pushModes, staff, (m) => m === "day") },
    { title: "手機不響，只在 App 裡看得到", note: "", list: names(app.pushModes, staff, (m) => m === "off") },
    { title: "會寄 Email 的", note: "10 分鐘內在 App 看過就不寄；一小時最多一封。", list: names(app.mailModes, staff, (m) => m !== "off") },
  ].filter((x) => x.list);

  return (
    <Screen header={false}>
      <Section title="手機通知">
        {/* 手機推播放最前面（杜杜龍 2026-11-18） */}
        <PushCard onTested={again} onChange={again} />
        <MyDevices tick={tick} />
        <InstallCard />
      </Section>
      <Section title="Email">
        <Card>
          {!data.emailReady ? <NoticeBox text="Email 通知尚未開放，之後開放時會依你的設定寄出。" /> : null}
          <Field
            label="聯絡信箱"
            value={email}
            onChange={setEmail}
            placeholder="name@example.com"
            hint={data.source === "central" ? "這和會員中心的「聯絡信箱」是同一個欄位，在這裡修改會同步更新會員中心，不影響登入。" : "測試帳號的信箱只存在本 App。"}
          />
          <Button label="儲存信箱" disabled={busy || !changed} onPress={() => save({ email: email.trim() || null }, email.trim() ? "已儲存信箱" : "已清除信箱")} />
          {toggle("重要通知", "只有報名結果、申請結果、明天開課這類重要的才寄", data.notifyEmail, (v) => save({ notifyEmail: v }, v ? "已開啟 Email 通知" : "已關閉 Email 通知"))}
          {toggle("每月學習報告", data.notifyEmail ? "每個月初一封：你的學習進度、本站成長、為你推薦" : "上面的 Email 關閉時不會寄", data.notifyEmail && data.monthly, (v) => save({ monthly: v }, v ? "已開啟每月學習報告" : "已關閉每月學習報告"), !data.notifyEmail)}
          {!data.email ? <AppText variant="caption" tone="muted">還沒有信箱，所以目前不會寄 Email。</AppText> : null}
        </Card>
      </Section>
      {msg ? <NoticeBox text={msg.text} tone={msg.ok ? "success" : "danger"} /> : null}
      <Section title="什麼時候收到">
        <Card style={{ gap: 10 }}>
          {rows.map((x) => (
            <View key={x.title}>
              <AppText variant="body" style={{ fontWeight: "700" }}>
                {x.title}
              </AppText>
              <AppText variant="caption" tone="muted">
                {x.list}
                {x.note ? `\n${x.note}` : ""}
              </AppText>
            </View>
          ))}
          {member.titles.includes("超級管理員") ? <Button variant="secondary" label="修改通知寄送設定" icon="options-outline" onPress={() => router.push("/admin/notice-delivery")} /> : null}
        </Card>
      </Section>
      <Section title="發送紀錄">
        <Card onPress={() => router.push("/settings/notice-log")} accessibilityLabel="查看發送紀錄">
          <AppText variant="headline">我發出的通知</AppText>
          <AppText tone="muted">上架課程、新增教材、課表上架時通知了多少人（不再另外通知你自己）。</AppText>
        </Card>
      </Section>
    </Screen>
  );
}
