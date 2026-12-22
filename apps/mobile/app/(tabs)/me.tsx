import { PasskeySettingRow } from "@/features/login/passkey";
import { LoginPanel } from "@/features/login/login-panel";
import { IdentitySettingRow } from "@/features/login/identities";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { confirmDanger } from "@/features/confirm";
import { useProfileGate } from "@/features/profile-gate";
import { openAccountCenter } from "@/features/account-link";
import type { AppConfig, Member } from "@/api/client";
import { visibleGroups } from "@/features/settings/menu";
import { SettingsMenu } from "@/features/settings/settings-menu";
import { PreviewEntry } from "@/features/preview-entry";
import { MODE_PROFILES, useModeProfile } from "@/lib/app-mode";
import { askSwitchToMaker, switchToElder } from "@/features/elder/mode-actions";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { GuestGate, AppText, BrandTitle, Button, Card, ListRow, LoadingView, NoticeBox, SandboxBanner, Screen, Section } from "@/ui";

/**
 * 頁尾：與寰宇中央會員網站的頁尾相同（淡色小字：左邊「隱私權政策」連結、右邊設計者署名）。
 * 只放在「設定」頁面最下方，其他頁面不顯示。尺寸與淺色模式的顏色照中央會員（14px、#5d6b62、署名 #cfd2c9）；深色模式用等比例的淡化色。
 */
function SiteFooter() {
  const { scheme } = useTheme();
  const link = scheme === "dark" ? "#a6adab" : "#5d6b62";
  const credit = scheme === "dark" ? "#3d4441" : "#cfd2c9";
  return (
    <View style={styles.foot}>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL("https://id.hglobal1985.com/privacy")}>
        <Text style={[styles.footText, { color: link, textDecorationLine: "underline" }]}>隱私權政策</Text>
      </Pressable>
      <Text style={[styles.footText, styles.credit, { color: credit }]}>系統設計 杜杜龍</Text>
    </View>
  );
}

export default function MeScreen() {
  const { member, ready, signInGoogle, signInDemo, signOut, deleteAccount, deleteCentralAccount, refreshMember } = useSession();
  // 進入設定頁就向會員中心更新一次獎銜與資料（1 分鐘內不重複）：App 沒有重新整理鈕，這裡是最自然的更新時機。
  useFocusEffect(
    useCallback(() => {
      void refreshMember(60_000);
    }, [refreshMember]),
  );
  const { next } = useLocalSearchParams<{ next?: string }>();
  const back = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const config = useApi<AppConfig>("/config");
  const gate = useProfileGate(member, false); // 只有「我」頁自動彈出（杜杜龍 2026-12-20）；這裡只保留點名片手動打開
  // 「會員職務指派」入口：只有中央判斷有權限的人才顯示（任何非 200 都當沒有權限）。
  const staffAccess = useApi<{ available: boolean }>(member ? "/staff-roles/access" : null);
  // 「我負責的會員」入口：先問中央自己是不是協助窗口（串接指令 2026-12-09.1；任何非 200 都當不是）。
  const assistMe = useApi<{ isHelper: boolean }>(member ? "/assist/me" : null);
  const demo = useApi<Member[]>(!member && config.data?.demoLogin ? "/demo-members" : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  // 至尊模式（杜杜龍 2026-11-24）：這頁只從模式面板的「帳號」進來；不顯示我的最愛與管理功能。
  const { features, key: modeKey } = useModeProfile();
  const isWeb = Platform.OS === "web";

  const run = async (key: string, fn: () => Promise<void>, done?: string) => {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
      if (done) setMessage({ tone: "success", text: done });
    } catch (e) {
      setMessage({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const removeAccount = async () => {
    const central = !member?.demo;
    const ok = await confirmDanger(
      "刪除帳號",
      central
        ? "會刪除你在所有寰宇 App 的帳號與資料（包含會員中心的個人資料與 Amway 資料、本 App 的學習紀錄、報名紀錄、徽章、通知），無法復原。\n\n確定後會請你再按一次 Google 登入確認身分。"
        : "將刪除這個測試帳號在本 App 的所有資料（學習紀錄、報名紀錄、徽章、通知）。",
      "確定刪除",
    );
    if (!ok) return;
    if (!central) return run("delete", deleteAccount, "已刪除測試帳號的資料。");
    // App 內直接刪除（中央串接指令 2026-11-28.3：不再重新登入 Google，確認視窗已要求輸入 ok）：中央刪除 → 成功才清本 App 資料。
    await run("delete", () => deleteCentralAccount());
  };

  // 管理功能（杜杜龍 2026-12-08 設定頁整合，款 5）：搜尋＋常用＋分組清單，全部來自功能總表（features/settings/menu.ts）；每一項誰看得到照舊。
  const groups = member && features.manageSection ? visibleGroups({ member, isWeb, isHelper: !!assistMe.data?.isHelper, staff: !!staffAccess.data?.available }) : [];
  return (
    <Screen>
      {gate.element}
      {/* 寰宇 logo＋標題動畫（杜杜龍 2026-12-21：首頁改成短影音後，這個共用元件搬到設定頁最上方；沒登入時登入面板裡已經有一份，不重複）。 */}
      {member ? <View style={{ alignItems: "center", paddingVertical: 8 }}><BrandTitle /></View> : null}
      {message ? <NoticeBox tone={message.tone} text={message.text} /> : null}
      {!ready ? <LoadingView /> : null}
      {/* 個人資訊卡（頭像、名字、獎銜、職務）、我的最愛、報名紀錄已移到底部選單「我」（杜杜龍 2026-12-07），設定頁只留管理與帳號。 */}
      {!member && ready ? (
        <Section title="">
          {/* 登入面板（杜杜龍 2026-12-21 重新排版）：寰宇 logo＋彩色標題、所有登入方式排成一疊；登入後整塊消失。 */}
          <LoginPanel
            busy={busy === "google"}
            onPasskeyDone={() => router.replace((back ?? "/") as Href)}
            onLogin={(p) => void run("google", async () => {
              await signInGoogle(back ?? "/", p);
              router.replace((back ?? "/") as Href); // 登入後預設回首頁
            })}
          />
          {config.data?.demoLogin ? (
            <>
              <SandboxBanner text="內部測試：也可以用以下測試身分登入（資料為示範用）。" />
              <Card style={{ paddingVertical: 0 }}>
                {(demo.data ?? []).map((m) => (
                  <ListRow
                    key={m.sub}
                    icon={m.role === "admin" ? "shield-checkmark-outline" : "person-outline"}
                    title={m.name}
                    subtitle={m.rank ? `示範獎銜：${m.rank.name}` : undefined}
                    onPress={() => run(`in-${m.sub}`, async () => {
                      await signInDemo(m.sub);
                      router.replace((back ?? "/") as Href);
                    })}
                    right={busy === `in-${m.sub}` ? <AppText tone="muted">登入中…</AppText> : undefined}
                  />
                ))}
              </Card>
            </>
          ) : null}
        </Section>
      ) : null}


      {/* 預覽版入口（杜杜龍 2026-12-13）：設定頁最上面第一個，只有超級管理員、網頁版看得到。 */}
      {features.manageSection ? <PreviewEntry member={member} /> : null}
      <SettingsMenu groups={groups} />

      {/* 字幕設定（杜杜龍 2026-12-17）：會員與訪客都看得到、都可以用（記在這台裝置）。 */}
      <Section title="顯示">
        <Card style={{ paddingVertical: 0 }}>
          {/* 超派／至尊模式切換（杜杜龍 2026-12-18：從主選單最右邊的模式鍵移到設定頁）。按了直接切換、不再確認。 */}
          {modeKey === "super" ? (
            <ListRow icon="text-outline" title={`切換到${MODE_PROFILES.elder.name}模式`} subtitle="長輩大字簡易版：字體放大、畫面簡化、可以用說的找課程" onPress={() => (switchToElder(), router.replace("/mode" as Href))} />
          ) : (
            <ListRow icon="text-outline" title={`回${MODE_PROFILES.super.name}模式`} subtitle="正常字體的完整版" onPress={() => void askSwitchToMaker()} />
          )}
          <ListRow icon="chatbox-ellipses-outline" title="字幕設定" subtitle="CC 字幕的大小、顏色、字體、底色、框線，三種範本一按套用" onPress={() => router.push("/settings/captions")} />
          {/* 短影音播放（杜杜龍 2026-12-22）：離開短影音頁面要暫停（預設）還是背景繼續播聲音，每個人自己選。 */}
          <ListRow icon="play-circle-outline" title="短影音播放" subtitle="離開短影音頁面時：暫停（預設），或像聽音檔一樣繼續播聲音" onPress={() => router.push("/settings/reels-play" as Href)} />
          {/* 我的關鍵字庫（杜杜龍 2026-12-20）：只有登入會員本人看得到、改得到。 */}
          {/* 我的獎章樣式（杜杜龍 2026-12-20：從「帳號」搬到「顯示」，它是畫面顯示的設定）。 */}
          {member && !member.demo ? <ListRow icon="ribbon-outline" title="我的獎章樣式" subtitle="選擇你看到的獎章圖版本（只有自己看得到）" onPress={() => router.push("/settings/badge-set")} /> : null}
          {member ? <ListRow icon="book-outline" title="我的關鍵字庫" subtitle="改自己逐字稿時學到的專有名詞，自動套用在你上傳的檔案" onPress={() => router.push("/settings/my-glossary" as Href)} /> : null}
        </Card>
      </Section>

      {member ? (
        <Section title="帳號">
          <Card style={{ paddingVertical: 0 }}>
            {!member.demo ? (
              <ListRow icon="person-circle-outline" title="完整版會員中心" subtitle="修改基本資料" onPress={openAccountCenter} />
            ) : null}
            {!member.demo ? <PasskeySettingRow /> : null}
            {!member.demo ? <IdentitySettingRow /> : null}
            {/* 通知設定（杜杜龍 2026-12-15：從通知頁右上角的齒輪搬到這裡）。 */}
            <ListRow icon="notifications-outline" title="通知設定" subtitle="手機通知與 Email" onPress={() => router.push("/settings/notifications")} />
            {features.deleteAccount ? <ListRow icon="trash-outline" title="刪除帳號" subtitle="刪除你在所有寰宇 App 的帳號與資料" onPress={removeAccount} /> : null}
          </Card>
        </Section>
      ) : null}

      {member ? (
        <Button
          variant="secondary"
          label={member.demo ? "登出" : "登出所有 App"}
          icon="log-out-outline"
          loading={busy === "logout"}
          onPress={() => run("logout", signOut)}
          fullWidth
        />
      ) : null}

      <SiteFooter />
      {member && !member.demo ? (
        <AppText variant="caption" tone="muted" selectable style={{ textAlign: "center" }}>
          會員 ID：{member.sub}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ foot: { flexDirection: "row", alignItems: "center", gap: 16, paddingTop: 4, paddingBottom: 40 }, footText: { fontSize: 14, lineHeight: 23 }, credit: { flex: 1, textAlign: "right" } });
