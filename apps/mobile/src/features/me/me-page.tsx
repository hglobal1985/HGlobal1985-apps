import { useChannelParts } from "@/features/people/person-card";
import { SelfInfoCard } from "@/features/me/self-info-card";
import { GuestPreviewButton, ViewAsButton, endGuestPreview, guestPreviewOf, useViewAsEdit } from "@/features/view-as/view-as";
import { PersonCardBySub } from "@/features/people/person-card";
import { LockerBody } from "@/features/locker/locker-body";
import { isSuperAdmin } from "@/lib/roles";
import { TopBar, TopBarButton } from "@/ui/top-bar";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { splitQuick, useQuickPicked } from "./me-quick";
import { MeQuickAdminSheet } from "./me-quick-admin";
import { LOCKER_NAME, type AssistMe, type Achievement, type LockerMine, type Order } from "@/api/client";
import { LockerPanel } from "@/features/locker/locker-panel";
import { SectionGuard } from "@/lib/lazy-part";
import { CardPanel } from "@/features/card/name-card";
import { useProfileGate, useProfileRedirect } from "@/features/profile-gate";
import { useModeProfile } from "@/lib/app-mode";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { EmptyState, GuestGate, Icon, LoadingView, Screen } from "@/ui";
import { useUiConfig } from "@/state/ui-config";
import { TEAM_LOCK_REASON } from "@/features/team/team-learning";
import { AchievementsPanel } from "./me-achievements";
import { MeGrid, type MeTile, type MeTileKey } from "./me-grid";
import { FinishedPanel, LearningPanel, useMyLearning } from "./me-learning";
import { MyListsPanel } from "./me-lists";
import { CommentsPanel, OrdersPanel, StagePanel, type MyPeople } from "./me-misc";

/**
 * 「我」（底部主選單第三格，杜杜龍 2026-12-07 選方案 3「宮格入口式」）：
 * 個人資訊卡＋原「學習中」頁＋原設定頁前三項（我的最愛、訂單紀錄→更名「報名紀錄」；我的書櫃已於 2026-12-15 永久移除）＋自己的個人頁（上台、留言、成就）
 * 全部合併在這唯一的窗口，舊頁面永久移除（舊網址 /orders、/my-lists、/achievements 只剩轉到這裡對應的格子）。
 * 版面：個人資訊卡 → 宮格（第一列：報名紀錄、我的最愛、留言；第二列：學習中、已完成、上台、成就）→ 選中那一格的內容。
 * 選哪一格記在網址 ?tab=（通知、其他頁面可以直接連到某一格）；沒指定＝第一個快捷按鈕的功能（杜杜龍 2026-12-15）。
 * 至尊模式沿用同一頁：沒有開放的功能（清單、留言、成就）格子自動不出現；報名紀錄只在網頁版（Apple／Google 規範）。
 */
export function MePage() {
  const { member, ready, reloadMember } = useSession();
  const chan = useChannelParts(member && (!member.demo || member.viewAs) ? member.sub : null);
  // 訪客檢視（杜杜龍 2026-12-17）：會員按「訪客檢視」＝整頁變成訪客看到的我的頁面；離開「我」頁就自動復原。
  const previewSub = guestPreviewOf();
  const reloadRef = useRef(reloadMember);
  reloadRef.current = reloadMember;
  useFocusEffect(useCallback(() => () => endGuestPreview(reloadRef.current), []));
  const { features, bigLayout, key: modeKey } = useModeProfile();
  const lay = useLayout();
  // 資料不全的提醒只在進「我」頁時出現（杜杜龍 2026-12-10，撤銷首頁提醒）：超派模式彈出上拉面板；至尊模式不用面板，改帶到模式頁填寫。
  const gate = useProfileGate(member, modeKey !== "elder");
  const viewAsEdit = useViewAsEdit(); // 檢視身份時點名片＝幫他改基本資料（杜杜龍 2026-12-15）
  useProfileRedirect(member, modeKey === "elder");
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { c } = useTheme();
  const [more, setMore] = useState<boolean | null>(null);
  const { config } = useUiConfig();
  // 自訂快捷按鈕已移除（杜杜龍 2026-12-15）：一律照超級管理員替這個身份設定的順序（以前會員自訂過的也不再用）。
  const [, , quickDefaults, quickReady] = useQuickPicked(!!member, config.app.meQuickAll, member ? `${member.sub}${member.viewAs ? ":view" : ""}` : "");
  const assist = useApi<AssistMe>(member ? "/assist/me" : null);
  const [quickAdmin, setQuickAdmin] = useState(false);
  const isWeb = Platform.OS === "web";
  const learning = useMyLearning();
  const people = useApi<MyPeople>(member ? `/people?sub=${encodeURIComponent(member.sub)}` : null);
  const orders = useApi<Order[]>(member && isWeb ? "/orders" : null);
  const lists = useApi<{ quota: { used: number } }>(member && isWeb && features.myLists ? "/my-lists" : null);
  const ach = useApi<Achievement[]>(member && features.achievements ? "/me/achievements" : null);
  const locker = useApi<LockerMine>(member ? "/locker/mine" : null);
  // 上方工具列一律顯示（杜杜龍 2026-12-12）；超級管理員（或正在檢視別人的身份時）右邊有「檢視身份」。
  const canViewAs = isSuperAdmin(member) || !!member?.viewAs;
  // 超級管理員另有「編輯」：替三種身份指定前 4 個快捷按鈕的順序（杜杜龍 2026-12-15，取代設定頁的「我」頁按鈕順序）。檢視別人身份時不顯示。
  const canEditQuick = isSuperAdmin(member) && !member?.viewAs;
  const right = canViewAs || canEditQuick ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {canEditQuick ? <TopBarButton label="編輯" iconName="create-outline" onPress={() => setQuickAdmin(true)} /> : null}
      {canViewAs ? <ViewAsButton /> : null}
    </View>
  ) : member || previewSub ? (
    <GuestPreviewButton />
  ) : undefined;
  const topBar = <TopBar safeTop shadow title="我" backTo="/" right={right} />;
  if (!ready) return <Screen topBar={topBar}><LoadingView /></Screen>;
  // 訪客檢視中：我的個人資訊卡＋訪客看得到的儲存櫃內容（和訪客打開我的頻道看到的一樣）。
  if (previewSub && !member)
    return (
      <Screen wide header={false} topBar={topBar}>
        <View style={styles.head}>
          <PersonCardBySub sub={previewSub} />
        </View>
        <View style={[styles.divider, { backgroundColor: c.border }]} />
        <SectionGuard resetKey={previewSub}>
          <LockerBody owner={previewSub} key={previewSub} />
        </SectionGuard>
      </Screen>
    );
  const earned = (ach.data ?? []).filter((a) => a.earned).length;
  const pendingOrders = (orders.data ?? []).filter((o) => o.status === "pending").length;
  const n = (v: number | undefined, unit: string) => (v === undefined ? "" : `${v} ${unit}`);
  // 所有人（含訪客）都看得到全部的格子；不能用的照樣顯示，點了在下方說明原因（杜杜龍 2026-12-12）。
  const guestLock = member ? undefined : "這個功能要登入才能使用。登入後，這裡會有你的學習進度、報名紀錄、清單與成就。";
  const canTeam = !!assist.data?.isHelper || !!assist.data?.isLeader;
  const tiles0: (MeTile | false)[] = [
    // 我的團隊（杜杜龍 2026-12-12：從設定頁搬到「我」頁）：團隊學習看板。
    { key: "team", label: "我的團隊", icon: "people-outline", note: assist.data?.teamCount ? `${assist.data.teamCount} 位` : "", lock: member && assist.data && !canTeam ? TEAM_LOCK_REASON : undefined },
    isWeb && { key: "orders", label: "報名紀錄", icon: "receipt-outline", note: pendingOrders ? `${pendingOrders} 筆審核中` : n(orders.data?.length, "筆") },
    isWeb && features.myLists && { key: "lists", label: "我的最愛", icon: "list-outline", note: n(lists.data?.quota.used, "份") },
    features.comments && { key: "comments", label: "留言", icon: "chatbubble-outline", note: n(people.data ? (people.data.learner?.comments.length ?? 0) : undefined, "則") },
    { key: "learning", label: "學習中", icon: "play-circle-outline", note: n(learning.data ? learning.counts.learning : undefined, "門") },
    features.meFinished && { key: "finished", label: "已完成", icon: "checkmark-circle-outline", note: n(learning.data && learning.idx.ready ? learning.counts.doneLessons : undefined, "堂") },
    { key: "stage", label: "上台", icon: "mic-outline", note: n(people.data ? (people.data.sharer?.lessons.length ?? 0) : undefined, "堂") }, // 個人上台的數量＝上台的教材堂數，和課程頁「我的上台」標題數字一樣（杜杜龍 2026-12-10）
    features.achievements && { key: "badges", label: "成就", icon: "trophy-outline", note: n(ach.data ? earned : undefined, "枚") },
    // Line儲存櫃（杜杜龍 2026-12-11）：用 LINE 傳來的照片、影片、連結、檔案；排在最後一格。
    { key: "locker", label: LOCKER_NAME, icon: "file-tray-full-outline", note: locker.data ? (locker.data.locker ? `${Object.values(locker.data.locker.counts).reduce((a, b) => a + b, 0)} 個` : "未開通") : "" },
    // 我的名片（杜杜龍 2026-12-12）：自我介紹、聯絡連結、主推清單與課程，顯示在個人頁最上面。
    { key: "card", label: "我的名片", icon: "id-card-outline", note: "" },
    // 邀請註冊（杜杜龍 2026-12-15）：專屬註冊連結、點擊次數、註冊名單；按了另開一頁（/invite）。
    { key: "invite", label: "邀請註冊", icon: "person-add-outline", note: "" },
  ];
  const tiles: MeTile[] = tiles0.filter((t): t is MeTile => !!t).map((t) => (guestLock ? { ...t, note: "", lock: guestLock } : t));
  const q0 = splitQuick(tiles, [], quickDefaults);
  // 至尊模式只顯示前 3 個快捷按鈕（杜杜龍 2026-12-15）：字放大後第 4 個會擠到第二列；第 4 個改收進「其他功能」。
  const q = bigLayout ? { ...q0, quick: q0.quick.slice(0, 3), rest: [...q0.quick.slice(3), ...q0.rest] } : q0;
  // 沒指定格子時，預設打開「第一個快捷按鈕」的功能（杜杜龍 2026-12-15：三種身份的第一個按鈕不同，各自依自己的第一個按鈕）。
  // 第一個是會另開一頁的（我的團隊、邀請註冊）就跳過、用下一個，免得一進「我」就被帶離開。
  const firstTile = q.quick.find((t) => t.key !== "team" && t.key !== "invite")?.key ?? "learning";
  const waiting = !tab && !quickReady;
  const cur: MeTileKey = tiles.some((t) => t.key === tab) ? (tab as MeTileKey) : firstTile;
  const curLock = tiles.find((t) => t.key === cur)?.lock;
  // 我的團隊（杜杜龍 2026-12-12）：可以用的人按了另開一頁（/team）；還不能用的照樣在下方說明原因。
  const pickTab = (k: MeTileKey) => (k === "team" && !tiles.find((t) => t.key === "team")?.lock ? router.push("/team") : k === "invite" && member ? router.push("/invite") : router.setParams({ tab: k }));
  const restOpen = more ?? false; // 每次進入一律收起（杜杜龍 2026-12-13）
  // 只顯示 4 個快捷按鈕，其他收在「其他功能」（杜杜龍 2026-12-11，me-quick.tsx）；每次進入一律收起，不因正在看的格子在裡面就自動展開（杜杜龍 2026-12-13）。
  const cols = lay.size === "compact" && bigLayout ? 3 : 4;
  return (
    <View style={{ flex: 1 }}>
    <Screen wide header={false} topBar={topBar}>
      {gate.element}
    {viewAsEdit.element}
      {member ? (
      <View style={styles.head}>
        {/* 名字下方不再寫中心（杜杜龍 2026-12-15）：中心只用名片下方的中心膠囊顯示；膠囊列和首頁共用 SelfPills。 */}
        <SelfInfoCard member={member} onPress={member.viewAs ? viewAsEdit.open : member.demo ? undefined : gate.open} editAvatar withPills below={chan.button} afterTitle={chan.count} />
      </View>
      ) : null}
      {/* 4 個快捷按鈕同一列，最右邊一欄小圖示＝展開其他功能（「自訂快捷按鈕」已移除，杜杜龍 2026-12-15）。 */}
      <MeGrid
        tiles={q.quick}
        value={waiting ? ("" as MeTileKey) : cur}
        cols={cols}
        onChange={pickTab}
        trailing={
          <View style={styles.side}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: restOpen }} accessibilityLabel={`其他功能，${q.rest.length} 個`} disabled={!q.rest.length} onPress={() => setMore(!restOpen)} style={[styles.sideBtn, { borderColor: restOpen ? c.accent : c.border, backgroundColor: restOpen ? c.accentSoft : c.surface }, !q.rest.length && { opacity: 0.4 }]}>
              <Icon name={restOpen ? "chevron-up" : "chevron-down"} size={18} color={c.accentText} />
            </Pressable>
          </View>
        }
      />
      {/* 其他功能（杜杜龍 2026-12-12 重新設計）：淡綠底的一條、強制一列小按鈕（按鈕自動縮窄、文字不縮小），和下方內容用分隔線隔開。 */}
      {restOpen && q.rest.length ? (
        <View style={[styles.restBox, { backgroundColor: c.accentSoft, borderColor: c.accent }]}>
          <MeGrid compact tiles={q.rest} value={cur} cols={q.rest.length} onChange={pickTab} />
        </View>
      ) : null}
      {/* 分隔線上下間隔一致（杜杜龍 2026-12-16）：Line儲存櫃的上方工具列自己多了 4 的上邊距（釘在頂端用），所以下方少 4，上下看起來一樣。 */}
      <View style={[styles.divider, { backgroundColor: c.border }, cur === "locker" && !curLock && { marginBottom: 0 }]} />
      {quickAdmin ? <MeQuickAdminSheet onClose={() => setQuickAdmin(false)} /> : null}
      {curLock ? (
        // 不能用的功能：格子照樣顯示，點了在這裡說明原因；訪客附登入鈕。
        member ? <EmptyState icon="lock-closed-outline" title="目前還不能使用" body={curLock} /> : <GuestGate body={curLock} />
      ) : (
        <>
      {/* 「回到剛才的學習」整組已移除（杜杜龍 2026-12-15）。 */}
      {/* 第一次進來、還不知道這個身份的第一個按鈕時先顯示讀取中，不先打開學習中再跳走（杜杜龍 2026-12-15）。 */}
      {/* 每個功能區塊各自防護：一塊出錯只影響那一塊，宮格還能換別的功能（杜杜龍 2026-12-16）。 */}
      {waiting ? <LoadingView /> : (<SectionGuard resetKey={cur}>
      {cur === "orders" ? <OrdersPanel /> : null}
      {cur === "lists" ? <MyListsPanel /> : null}
      {cur === "comments" ? <CommentsPanel p={people} /> : null}
      {cur === "learning" ? <LearningPanel l={learning} /> : null}
      {cur === "finished" ? <FinishedPanel l={learning} /> : null}
      {cur === "stage" ? <StagePanel p={people} /> : null}
      {cur === "badges" ? <AchievementsPanel /> : null}
      {cur === "locker" ? <LockerPanel /> : null}
      {cur === "card" ? <CardPanel /> : null}
      {cur === "team" ? <TeamRedirect /> : null}
      {cur === "invite" && member ? <InviteRedirect /> : null}
      </SectionGuard>)}
        </>
      )}
    </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: "center", gap: space.xs },
  side: { width: 34, gap: space.xs },
  restBox: { borderWidth: 1, borderRadius: 14, padding: space.xs },
  divider: { height: 2, borderRadius: 1, marginVertical: space.xs },
  sideBtn: { flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 10 },
});

/** 舊網址 ?tab=team：換成我的團隊整頁（/team）。 */
function InviteRedirect() {
  useEffect(() => void router.replace("/invite"), []);
  return null;
}
function TeamRedirect() {
  useEffect(() => void router.replace("/team"), []);
  return null;
}
