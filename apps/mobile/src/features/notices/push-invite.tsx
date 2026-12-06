import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { PUSH_TEXT } from "@/features/push-switch";
import { trackFeature } from "@/lib/feature-track";
import { enablePush, pushState, type PushState } from "@/lib/web-push";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const KEY = "push-invite:snooze-until";
const SNOOZE_DAYS = 14;

/**
 * 推播開啟引導（杜杜龍 2026-12-06 通知重新規劃第 3 階段）：這支裝置還沒開手機通知、而且可以開時，在通知頁最上面放一張卡。
 * 「開啟通知」＝立刻開（瀏覽器會問一次權限）；「以後再說」＝14 天內不再出現。iPhone 還沒加入主畫面時，改成教怎麼加入。
 * 已開啟、被封鎖、不支援的裝置都不顯示（到「通知設定」看原因）。
 */
export function PushInvite() {
  const { c } = useTheme();
  const { config } = useUiConfig();
  const [state, setState] = useState<PushState | null>(null);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let alive = true;
    void Promise.all([pushState().catch(() => "unsupported" as const), AsyncStorage.getItem(KEY).catch(() => null)]).then(([s, until]) => {
      if (!alive) return;
      setState(s);
      setHidden(!!until && Number(until) > Date.now());
    });
    return () => {
      alive = false;
    };
  }, []);
  if (hidden || (state !== "off" && state !== "ios-needs-install")) return null;
  const { quietFrom: from, quietTo: to } = config.app;
  const quiet = from !== to ? `晚上 ${from}:00～早上 ${to}:00 不打擾。` : "";
  const later = () => {
    setHidden(true);
    void AsyncStorage.setItem(KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000)).catch(() => undefined);
  };
  const enable = async () => {
    setBusy(true);
    setErr(null);
    try {
      const next = await enablePush();
      setState(next);
      if (next === "on") {
        trackFeature("push_enable");
        flashText("已開啟手機通知");
      } else setErr(PUSH_TEXT[next]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "開啟失敗，請稍後再試");
    }
    setBusy(false);
  };
  return (
    <Card style={{ gap: space.sm, borderColor: c.accent }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
          <Icon name="notifications" size={22} color={c.accentText} />
        </View>
        <AppText variant="headline" style={{ flex: 1 }}>
          開啟手機通知
        </AppText>
      </View>
      <AppText variant="callout">
        {state === "ios-needs-install" ? PUSH_TEXT["ios-needs-install"] : `報名結果、繳費提醒、要審核的報名，第一時間跳出提醒，不用一直打開 App 查看。${quiet}`}
      </AppText>
      {err ? (
        <AppText variant="caption" tone="danger">
          {err}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="以後再說" disabled={busy} onPress={later} fullWidth />
        </View>
        {state === "off" ? (
          <View style={{ flex: 1.3 }}>
            <Button label="開啟通知" icon="notifications-outline" loading={busy} disabled={busy} onPress={enable} fullWidth />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
