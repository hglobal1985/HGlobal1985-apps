import "@/lib/global-scale"; // 共用：全站字體、圖示、按鈕放大（平板、電腦、至尊模式）
import "@/lib/install-app"; // 共用：「加入主畫面」要最早載入
import { router, Stack, usePathname, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { AdaDock, useIsFullBleed } from "@/farm/ada-dock";
import { CourseHall } from "@/farm/ada-hall";
import { getElder, setElder } from "@/lib/elder-mode";
import { CelebrateHost } from "@/farm/fx";
import { loadFarmTheme, useFarmTheme } from "@/farm/themes";
import { installBrowserNavLock } from "@/lib/browser-nav-lock";
import { installBottomGap } from "@/lib/bottom-gap";
import { installErrorReporting } from "@/lib/error-report";
import { BottomBar } from "@/ui/bottom-bar";
import { installNoPageZoom } from "@/lib/no-page-zoom";
import { listenPush } from "@/lib/push-messages";
import { healPush } from "@/lib/web-push";
import { installNoAutofill } from "@/lib/no-autofill";
import { installStableScrollbar } from "@/lib/stable-scrollbar";
import { installSound } from "@/lib/sound";
import { UpdatePrompt } from "@/lib/update-prompt";
import { installNoPullRefresh } from "@/lib/no-pull-refresh";
import { devSignIn, signIn, webLoginAvailable } from "@/central/auth";
import { PRIVACY_URL } from "@/central/config";
import { SessionProvider, useSession } from "@/state/session";
import { font, useColors } from "@/kit";
import { PixelBox, PixelButton } from "@/farm/pixel-box";
import { TitleScene } from "@/farm/scenes";
import { loginFlowerXml } from "@/farm/login-flower";
import { ScopedSvgXml } from "@/farm/svg-ids";
import { GameText } from "@/farm/ui";
import { Btn, Field, flashError, Hosts, Loading, T } from "@/kit";

installErrorReporting(); // 共用：前台錯誤自動回報（lib/error-report.ts，與行動大學同一份）；舊版網頁檔案失效時自動重新載入

export default function Root() {
  // 共用的全站行為（與行動大學相同）：禁止雙指縮放頁面、底部安全區、下拉重新整理、固定捲軸位置。
  useEffect(() => installNoPageZoom(), []);
  useEffect(() => installNoAutofill(), []); // 鍵盤上方不跳密碼／信用卡／地址自動填入（杜杜龍 2026-12-15）
  useEffect(() => installBottomGap(), []);
  useEffect(() => installBrowserNavLock(), []);
  useEffect(() => installNoPullRefresh(), []); // 網頁禁止下拉重新整理（杜杜龍 2026-12-02）
  useEffect(() => installStableScrollbar(), []);
  useEffect(() => installSound(), []); // 全站點擊／滑動音效與背景音樂（lib/sound.ts）
  // 讀回上次選的畫面風格（farm/themes.ts）
  useEffect(() => {
    void loadFarmTheme();
  }, []);
  // 已取消至尊模式（杜杜龍 2026-11-30）：以前開過的人，自動切回一般版。
  useEffect(() => {
    if (getElder().on) setElder({ on: false });
  }, []);
  return (
    <SafeAreaProvider>
      <Hosts>
        <SessionProvider>
          <StatusBar style="light" />
          <Gate />
          <UpdatePrompt />
        </SessionProvider>
      </Hosts>
    </SafeAreaProvider>
  );
}

function Gate() {
  const s = useSession();
  const c = useColors();
  const path = usePathname();
  const theme = useFarmTheme();
  const insets = useSafeAreaInsets();
  const bleed = useIsFullBleed();
  // 手機通知（與行動大學同一份共用模組，杜杜龍 2026-12-23）：登記壞掉自動修好；點通知由畫面自己換頁，不用整個重新載入。
  const who = s.signedIn ? (s.me?.memberId ?? "") : "";
  useEffect(() => {
    if (!who) return;
    const t = setTimeout(() => void healPush(who), 8_000);
    const off = listenPush({ push: () => (s.invalidate(), false), open: (link) => (router.push(link as Href), true) });
    return () => {
      clearTimeout(t);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who]);
  if (s.gate === "paused") return <Message title="系統維護中" note="請稍後再回來，造成不便請見諒。" />;
  if (s.gate === "killed") return <Message title="這個 App 已停止服務" note="如有問題請聯絡你的助教。" />;
  if (s.gate === "update") return <Message title="請更新 App" note="目前的版本太舊了，請到 App Store 或 Google Play 更新後再使用。" />;
  if (!s.ready) return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: "center" }}><Loading /></View>;
  // 從中央登入回來（/auth/done）：交給 auth/done 頁導回原本要去的頁面（不用先登入）
  // 未登入的訪客：第一頁（/）一樣是交誼廳，點任何功能才跳出登入；其他網址直接顯示登入頁
  if (!s.signedIn && !path.startsWith("/auth/")) {
    if (path === "/" && !s.deleted) return <SafeAreaInsetsContext.Provider value={insets}><CourseHall id={null} guestPanel={<LoginBox deleted={false} />} /></SafeAreaInsetsContext.Provider>;
    return <Login deleted={s.deleted} />;
  }
  return (
    <View style={{ flex: 1 }}>
      {/* 美國總部亞達城風格：沒有底部選單，改成浮在畫面上的返回／選單按鈕（全站統一，不占版面；非滿版頁面內容自動往下留 54px） */}
      <View style={{ flex: 1 }}>
        <SafeAreaInsetsContext.Provider value={theme === "ada" && !bleed ? { ...insets, top: insets.top + 6 } : insets}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
        </SafeAreaInsetsContext.Provider>
      </View>
      {theme === "ada" ? <AdaDock /> : null}
      {/* 底部主選單：共用元件（與行動大學同一個；分頁設定在 src/lib/nav-tabs.tsx）；亞達城風格整個拿掉 */}
      {theme === "ada" ? null : <BottomBar />}
      <CelebrateHost />
    </View>
  );
}

function Message({ title, note }: { title: string; note: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }}>
      <Text style={[font.page, { color: c.fg, textAlign: "center" }]}>{title}</Text>
      <T muted style={{ textAlign: "center" }}>{note}</T>
    </View>
  );
}

function Login({ deleted }: { deleted: boolean }) {
  return (
    <TitleScene>
      <LoginBox deleted={deleted} />
    </TitleScene>
  );
}

function LoginBox({ deleted }: { deleted: boolean }) {
  const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  const canGoogle = webLoginAvailable();
  return (
      <PixelBox tone="wood" bw={4} pad={16} gap={12} innerStyle={{ alignItems: "center", gap: 12 }}>
        <PixelBox tone="cream" bw={3} pad={10} gap={4} style={{ alignSelf: "stretch" }} innerStyle={{ alignItems: "center", gap: 4 }}>
          <ScopedSvgXml xml={loginFlowerXml} width={72} height={72} />
          <GameText size={26}>寰宇繳作業系統</GameText>
          <GameText size={14} style={{ color: "#6e4f30" }}>種下作業，收成成長</GameText>
        </PixelBox>
        {deleted ? <GameText size={13}>你的帳號已刪除。</GameText> : null}
        {canGoogle ? (
          <View style={{ alignSelf: "stretch" }}>
            <PixelButton
              label="使用 Google 登入"
              tone="green"
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await signIn();
                } catch (e) {
                  flashError(e);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        ) : (
          <View style={{ alignSelf: "stretch", gap: 8 }}>
            <GameText size={13}>本機測試：輸入測試代號登入（admin 開頭＝超級管理員）</GameText>
            <Field value={dev} onChangeText={setDev} placeholder="例如 admin1、amy" autoCapitalize="none" />
            <Btn label="測試登入" flex={false} disabled={!dev.trim()} onPress={() => devSignIn(dev.trim())} />
          </View>
        )}
        <GameText size={12} style={{ color: "#6e4f30", textAlign: "center" }}>和其他寰宇 App 共用同一個帳號；在同一支手機登入過任何一個，就會自動登入。</GameText>
        <Pressable accessibilityRole="link" onPress={() => (Platform.OS === "web" ? window.open(PRIVACY_URL, "_blank") : Linking.openURL(PRIVACY_URL))} style={{ minHeight: 44, justifyContent: "center" }}>
          <GameText size={14} style={{ color: "#2f6e1f", textDecorationLine: "underline" }}>隱私權政策</GameText>
        </Pressable>
      </PixelBox>
  );
}
