import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { PUSH_TEXT } from "@/features/push-switch";
import { trackFeature } from "@/lib/feature-track";
import { isStandalone } from "@/lib/install-app";
import { enablePush, pushState } from "@/lib/web-push";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

const KEY = "first-open-push:asked";

/**
 * 安裝後第一次開啟就請使用者開手機通知（杜杜龍 2026-12-15）：從主畫面圖示開啟（已安裝的 App 版）、已登入、這台還沒開通知時，
 * 自動從下方彈出「開啟手機通知」面板；按「開啟通知」才向手機要權限（手機規定要由使用者按一下才能問）。
 * 每台裝置只自動問這一次；之後還沒開的話，通知頁的開啟邀請卡、報名審核中面板的通知橫條照常提醒。
 * 訪客還不能收通知（要登入才綁得到人），所以等他登入後的第一次再問。只放在根版面一處。
 */
export function FirstOpenPush() {
  const { c } = useTheme();
  const { member } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !member || !isStandalone()) return;
    let alive = true;
    void (async () => {
      if (await AsyncStorage.getItem(KEY).catch(() => "1")) return;
      const s = await pushState().catch(() => "unsupported" as const);
      if (!alive || s !== "off") return;
      setOpen(true);
      void AsyncStorage.setItem(KEY, String(Date.now())).catch(() => undefined);
    })();
    return () => {
      alive = false;
    };
  }, [member]);
  if (!open) return null;
  const enable = async () => {
    setBusy(true);
    setErr(null);
    try {
      const next = await enablePush();
      if (next === "on") {
        trackFeature("push_enable");
        flashText("已開啟手機通知");
        setOpen(false);
      } else setErr(PUSH_TEXT[next]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "開啟失敗，請稍後再試");
    }
    setBusy(false);
  };
  return (
    <BottomSheet onClose={() => setOpen(false)}>
      <View style={{ gap: space.md, alignItems: "center" }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
          <Icon name="notifications" size={40} color={c.accentText} />
        </View>
        <AppText variant="title" style={{ textAlign: "center" }}>
          開啟手機通知
        </AppText>
        <AppText variant="callout" style={{ textAlign: "center" }}>
          報名審核結果、新課程、留言回覆，第一時間跳出提醒，不用一直打開 App 查看。
        </AppText>
        {err ? (
          <AppText variant="caption" tone="danger" style={{ textAlign: "center" }}>
            {err}
          </AppText>
        ) : null}
        <View style={{ alignSelf: "stretch", gap: space.sm }}>
          <Button label="開啟通知" icon="notifications-outline" loading={busy} disabled={busy} onPress={() => void enable()} fullWidth />
          <Button variant="cancel" label="以後再說" disabled={busy} onPress={() => setOpen(false)} fullWidth />
        </View>
      </View>
    </BottomSheet>
  );
}
