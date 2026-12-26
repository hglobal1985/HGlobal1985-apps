/** 我的 → 設定 → 通知：這一台要不要響、哪幾台會收到、要不要寄信、每一種通知怎麼提醒。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, flashText, FormBlock, ListRow, LoginPrompt, Screen, SkeletonRows, SwitchRow, Text } from "@kit/ui";
import { canPage } from "@shared/pages/index.ts";
import type { NoticePrefs, PushDevice, PushTest } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import { InstallCard } from "@/shell/install/card.tsx";
import { PUSH_SAY, pushOs, thisDevice } from "./push";
import { usePush } from "./use-push.ts";

const PATH = "/notices/settings";
/** 伺服器說送到了、手機卻沒跳出來時要檢查的地方（只列這一台用得到的）。 */
const CHECK: Record<ReturnType<typeof pushOs>, string[]> = {
  ios: ["「設定 › 通知 › 行動大學」要打開「允許通知」和「橫幅」", "同一頁的「即時通知摘要」要關掉，不然會集中到固定時間才一起出現", "「勿擾」「專注模式」要關掉", "要從主畫面的圖示打開，不是從 Safari"],
  android: ["手機的「設定 › 應用程式 › Chrome（或行動大學）› 通知」要打開", "同一頁的「電池」要選「不受限制」，不然螢幕關著時會很晚才跳出來", "Chrome 右上角 ⋮ › 設定 › 通知：這個網站要「允許」", "「勿擾模式」要關掉"],
  desk: ["電腦的「系統設定 › 通知 › Chrome」要允許，樣式選「橫幅」或「提示」", "Chrome 網址列左邊的圖示 › 通知：要「允許」", "「勿擾」「專注模式」要關掉", "Chrome 要開著（縮小沒關係），整個關掉就收不到"],
};

export default function NoticeSettings() {
  const { state } = useSession();
  return (
    <Screen title="通知設定" up="/me/settings">
      {state === "guest" ? <LoginPrompt title="登入後就能設定通知" /> : <Body />}
    </Screen>
  );
}
function Body() {
  const { viewer } = useSession();
  const { sp } = useTheme();
  const { data, error, reload } = useApi<NoticePrefs>(PATH);
  if (!data) return error ? <ErrorView message={error} onRetry={() => void reload()} /> : <SkeletonRows count={6} />;
  const save = (x: Partial<Pick<NoticePrefs, "mail" | "monthly">>) => void mutate<NoticePrefs>(PATH, (p) => ({ ...p, ...x }), () => api("PUT", PATH, x)).catch((e) => flashText(errorText(e), "bad"));
  const { kinds: k, quietFrom, quietTo } = data;
  const when = [
    { title: "馬上響", note: "聊天訊息隨時都會響。", list: k.ring },
    { title: "白天才響", note: quietFrom === quietTo ? "" : `晚上 ${quietFrom} 點～早上 ${quietTo} 點不響，早上一次補送。`, list: k.quiet },
    { title: "手機不響，只在 App 裡看得到", note: "", list: k.none },
    { title: "會寄 Email 的", note: "十分鐘內在 App 看過就不寄；一小時最多一封。", list: k.mail },
  ].filter((x) => x.list.length);
  return (
    <>
      <InstallCard />
      <FormBlock title="手機通知">
        <ThisDevice onChange={() => void reload()} />
      </FormBlock>
      {data.devices.length ? <Devices list={data.devices} /> : null}
      <FormBlock title="Email">
        <View>
          <SwitchRow label="重要通知" sub="只有報名結果、申請結果、明天開課這類重要的才寄" value={data.mail} onChange={(mail) => save({ mail })} />
          <SwitchRow label="每月學習報告" sub="每個月初一封：你的學習進度、本站成長、為你推薦" value={data.mail && data.monthly} onChange={(monthly) => save({ monthly })} why={data.mail ? undefined : "上面的「重要通知」關掉時不會寄"} />
          <ListRow title="聯絡信箱" subtitle="信要寄到哪裡，在基本資料裡改" icon="mail-outline" href="/me/settings/profile" />
        </View>
      </FormBlock>
      <FormBlock title="什麼時候收到">
        <View style={{ gap: sp(12) }}>
          {when.map((x) => (
            <View key={x.title} style={{ gap: 2 }}>
              <Text bold>{x.title}</Text>
              <Text variant="callout" tone="muted">
                {x.list.join("、")}
              </Text>
              {x.note ? (
                <Text variant="callout" tone="muted">
                  {x.note}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      </FormBlock>
      <Card gap={0}>
        <ListRow title="發送紀錄" subtitle="上架課程、新增教材、發布課表時通知了多少人" icon="paper-plane-outline" href="/me/notices/log" line={canPage(viewer, "notices")} />
        {canPage(viewer, "notices") ? <ListRow title="修改每一種通知怎麼提醒" subtitle="全站一起改（管理中心）" icon="options-outline" href="/admin/notices" /> : null}
      </Card>
    </>
  );
}
/** 這一台的開關、傳一則測試。 */
function ThisDevice({ onChange }: { onChange: () => void }) {
  const { c, sp } = useTheme();
  const { state, busy, turn } = usePush();
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<PushTest | null>(null);
  const can = state === "on" || state === "off";
  const flip = (on: boolean) => {
    setTest(null);
    void turn(on).then(onChange);
  };
  const run = async () => {
    setTesting(true);
    try {
      setTest(await api<PushTest>("POST", "/push/test"));
      onChange();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setTesting(false);
  };
  return (
    <View style={{ gap: sp(10) }}>
      <SwitchRow icon={state === "on" ? "notifications" : "notifications-outline"} label="這一台的通知" sub="每支手機、每台電腦各自打開" value={state === "on"} disabled={busy || !can} onChange={flip} />
      {state ? (
        <View style={{ borderRadius: 12, padding: sp(12), backgroundColor: can ? c.surfaceMuted : c.warningSoft }}>
          <Text variant="callout">{PUSH_SAY[state]}</Text>
        </View>
      ) : null}
      {state === "on" ? <Button variant="secondary" icon="notifications-outline" label="傳一則測試通知給我" fullWidth loading={testing} onPress={() => void run()} /> : null}
      {test ? (
        <View style={{ gap: sp(6), borderRadius: 12, padding: sp(12), backgroundColor: c.surfaceMuted }}>
          {test.results.length ? (
            test.results.map((r) => (
              <Text key={r.id} variant="callout" bold tone={r.ok ? "success" : "danger"}>
                {r.ok ? `${r.name}：已送達` : `${r.name}：${r.reason}`}
              </Text>
            ))
          ) : (
            <Text variant="callout" tone="danger">
              你的帳號還沒有裝置打開通知：請把上面的開關關掉，再打開一次。
            </Text>
          )}
          {test.ok ? (
            <>
              <Text variant="callout" bold style={{ marginTop: sp(4) }}>
                送到了、這一台卻沒跳出來？請檢查：
              </Text>
              {CHECK[pushOs()].map((x, i) => (
                <Text key={x} variant="callout" tone="muted">
                  {i + 1}. {x}
                </Text>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
/** 這個帳號有哪幾台會收到通知；不用的可以移除（在那一台再打開一次就回來了）。 */
function Devices({ list }: { list: PushDevice[] }) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => void thisDevice().then(setMine), [list]);
  const drop = (d: PushDevice) =>
    void mutate<NoticePrefs>(PATH, (p) => ({ ...p, devices: p.devices.filter((x) => x.id !== d.id) }), () => api("DELETE", `/push/devices/${d.id}`)).catch((e) => flashText(errorText(e), "bad"));
  return (
    <FormBlock title={`會收到通知的裝置（${list.length}）`}>
      <View>
        {list.map((d, i) => (
          <ListRow
            key={d.id}
            title={d.id === mine ? `${d.name}（這一台）` : d.name}
            subtitle={d.bad ? "最近都送不進去，請在那一台打開行動大學一次" : d.okAt ? `最近送達：${agoText(d.okAt)}` : `${agoText(d.at)}登記，還沒送過`}
            line={i < list.length - 1}
            right={d.id === mine ? undefined : <Button size="small" variant="secondary" label="移除" onPress={() => drop(d)} />}
          />
        ))}
      </View>
    </FormBlock>
  );
}
