import { SelfInfoCard } from "@/features/me/self-info-card";
import { openChatTab } from "@/features/chat/chat-topbar";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useEffect } from "react";
import { hasUnsaved, runGuarded } from "@/lib/unsaved-guard";
import { Pressable, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { PushSwitchRow } from "@/features/push-switch";
import { AccountCenterLink, ProfilePrompt } from "@/features/profile-prompt-parts";
import { MODE_PROFILES } from "@/lib/app-mode";
import { useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Button, GuestGate, InstallCard, LoadingView, Screen } from "@/ui";
import { askSwitchToMaker, FontSizeCard } from "./mode-actions";

/**
 * 至尊模式頁（杜杜龍 2026-11-24：按底部「至尊」鍵整頁顯示，至尊模式一律不用上拉選單）。由上到下：
 * 最上方並排「報名紀錄｜超派模式」（杜杜龍 2026-11-24）→ 會員抬頭（頭像＋姓名／獎銜，獎章在右邊與頭像同高）→ 會員資料表單（與超派模式是同一個元件 ProfilePrompt，不加標題）
 * → 字體大小（勾「跟著手機」時＋／－灰掉）→ 帳號。
 */
export function ModePage() {
  const { member, ready } = useSession();
  const lay = useLayout();
  const { c } = useTheme();
  const { fill } = useLocalSearchParams<{ fill?: string }>(); // 登入後自動帶過來（會員資料沒填完）：捲到沒填的欄位
  // 返回（含瀏覽器／手機返回鍵）離開前：表單有未儲存的改動就攔下，交給表單顯示「尚未儲存」與「放棄」。
  const nav = useNavigation();
  useEffect(
    () =>
      (nav as unknown as { addListener: (n: string, f: (e: { preventDefault: () => void; data: { action: never } }) => void) => () => void }).addListener("beforeRemove", (e) => {
        if (!hasUnsaved()) return;
        e.preventDefault();
        runGuarded(() => nav.dispatch(e.data.action));
      }),
    [nav],
  );
  return (
    <Screen>
      {/* 平板／電腦：內容欄收窄到 720 並置中（杜杜龍 2026-11-26：iPad 上字與欄位一路拉滿、表單很長）；手機維持滿版。 */}
      <View style={{ gap: space.lg, width: "100%", maxWidth: lay.large ? 720 : undefined, alignSelf: "center" }}>
      {/* 最上方：「加到主畫面」邀請卡（杜杜龍 2026-11-24）；與超派首頁同一個元件，安裝後自動不再顯示。 */}
      <InstallCard dismissible />
      {/* 最上方：訊息通知（勾選）→ 前往完整版會員中心 → 並排「報名紀錄｜超派模式」（杜杜龍 2026-11-24） */}
      {member ? (
        <>
          <PushSwitchRow banner />
        </>
      ) : null}
      {/* 回超派模式：獨立一整列、文字完整顯示，放在訊息通知下方（杜杜龍 2026-12-12，取代原本和報名紀錄並排、字被截成「超派模…」）。 */}
      <Pressable accessibilityRole="button" accessibilityLabel={`回${MODE_PROFILES.super.name}模式，正常字體`} onPress={() => runGuarded(() => void askSwitchToMaker())} style={({ pressed }) => [{ minHeight: 56, borderRadius: 14, borderWidth: 3, borderColor: c.danger, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: space.md, paddingVertical: space.sm }, pressed && { opacity: 0.8 }]}>
        <AppText style={{ color: c.danger, fontWeight: "800", textAlign: "center" }}>{`回${MODE_PROFILES.super.name}模式/正常字體`}</AppText>
      </Pressable>
      {/* 報名紀錄搬到聊天 › AI助理(報名與審核)（杜杜龍 2026-12-20）。 */}
      <Button variant="secondary" label="報名紀錄" onPress={() => runGuarded(() => (member ? openChatTab("system") : openTab("/me" as never)))} fullWidth />
      {member && !member.demo ? <AccountCenterLink /> : null}
      {!ready ? <LoadingView /> : null}
      {member ? (
        <>
          <SelfInfoCard member={member} scale={1.15} stacked editAvatar />
          {member.demo ? null : <ProfilePrompt inline focusMissing={fill === "1"} initial={member.profileForm ?? null} onClose={() => undefined} />}
        </>
      ) : ready ? (
        <GuestGate body="登入後即可報名課程、記錄學習進度。" />
      ) : null}
      <FontSizeCard />
      {member ? null : <Button variant="secondary" icon="person-circle-outline" label="登入" onPress={() => runGuarded(() => openTab("/me"))} fullWidth />}
      </View>
    </Screen>
  );
}
