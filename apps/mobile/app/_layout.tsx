import "@/lib/mode-link"; // 分享網址的 ?m=XL → 至尊模式（要最先載入）
import { forgetResume } from "@/lib/resume-snapshot"; // 縮小 App 被系統回收後重新開啟：放回原本的資料、捲動位置、影片（杜杜龍 2026-12-20；要早於任何畫面讀資料）
import "@/lib/keyboard"; // 鍵盤開著時的「上一頁＝只收鍵盤」要比其他上一頁處理更早登記（杜杜龍 2026-12-13）
import { ViewAsBanner } from "@/features/view-as/view-as";
import { PreviewBanner } from "@/features/preview-banner";
import { NavTrailRecorder } from "@/lib/nav-trail";
import { InstallManifest } from "@/features/login/install-manifest";
import "@/lib/global-scale"; // 全站字體、圖示、按鈕放大（平板 1.3、電腦 1.1，theme/ui-scale.ts）
import "@/lib/install-app";
import "@/lib/invite-link"; // 分享網址的 ?r=邀請碼：記住介紹人（杜杜龍 2026-12-15），要早於導覽套件讀網址
import "@/lib/url-alias"; // 要早於導覽套件登記「上一頁」事件（短網址不讓導覽紀錄被重設，杜杜龍 2026-12-06） // 要最早載入，才接得到瀏覽器只送一次的「可安裝」事件
import { installErrorReporting, reloadIfStaleChunk, reportClientError } from "@/lib/error-report";
import { Stack } from "expo-router/stack";
import { router, usePathname } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { installVisitTracking } from "@/lib/usage";
import { DeviceReport } from "@/lib/device-report";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { Platform, Pressable, Text, View } from "react-native";
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppGate } from "@/features/app-gate";
import { ConfirmSheetHost } from "@/features/confirm";
import { FilePlayHost } from "@/features/file-play/file-play-host";
import { TitleSyncDaily } from "@/features/title-sync-daily";
import { FlashHost } from "@/ui/flash-notice";
import { KeyboardBarHost } from "@/ui/keyboard-bar";
import { PlayerLayer } from "@/features/player/player-layer";
import { installNoPageZoom } from "@/lib/no-page-zoom";
import { installNoAutofill } from "@/lib/no-autofill";
import { installNarrowZoom } from "@/lib/narrow-zoom";
installNarrowZoom(); // 要在第一次畫面之前（接管視窗大小），電腦版整頁等比例放大
import { installStableScrollbar } from "@/lib/stable-scrollbar";
import { installWebPullRefresh } from "@/lib/web-pull-refresh";
import { CenterNamesProvider } from "@/state/center-names";
import { SessionProvider } from "@/state/session";
import { UiConfigProvider } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { installBottomGap } from "@/lib/bottom-gap";
import { useElderVersion } from "@/lib/elder-mode";
import { restoreScroll, trackScroll } from "@/lib/keep-scroll";
import { useLayout } from "@/theme/layout";
import { UpdateNotice } from "@/features/update-notice";
import { InviteCodeSync } from "@/features/invite-code-sync";
import { CaptionStyleSync } from "@/features/caption-style-sync";
import { InstallBanner } from "@/ui/install-banner";
import { FirstOpenPush } from "@/features/notices/first-open-push";
import { NoticeLive } from "@/features/notices/notice-live";
import { BottomBar, TopBar, TopBarShadow } from "@/ui";
import { OpenGuide } from "@/features/open-guide";
import { guideOn } from "@/lib/open-guide";
import { SettingsGroupTabs } from "@/features/settings/group-tabs";
import { findSettingsRoute } from "@/features/settings/menu";
import { GuardBanner } from "@/features/admin/guard-banner";
import "@/features/perm/driver"; // 功能權限模組：把「這個元素要不要畫、編輯模式的鑰匙標記」接到共用元件（packages/ui 的 lib/perm-point）
import { permPageOf } from "@/features/perm/contract";
import { PermEditBar, PermEditButton } from "@/features/perm/perm-header";
import { PermHost } from "@/features/perm/perm-host";
import { UploadStatusBar } from "@/features/upload/upload-status-bar";
import { afterFirstFeed, dropBootWait } from "@/lib/first-feed";
import { reelsAhead } from "@/features/reels/reel-early";
import { IphoneTopInset, useStatusBarHeight } from "@/lib/iphone-top";

installErrorReporting(); // 前台錯誤自動回報（lib/error-report.ts）

/** 任何頁面畫面出錯時顯示的白話畫面（Expo Router 的根錯誤邊界）：自動回報錯誤，提供「重新載入」。 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    dropBootWait();
    reportClientError("render", error);
    reloadIfStaleChunk(error); // 網站剛更新、舊網頁找不到新的頁面檔：自動重新載入最新版（lib/error-report.ts）
  }, [error]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16, backgroundColor: "#F8F6EF" }}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: "#1B2A22", textAlign: "center" }}>這個畫面暫時出了點問題</Text>
      <Text style={{ fontSize: 15, color: "#55605A", textAlign: "center" }}>已自動回報給我們。請按下方按鈕重新載入。</Text>
      <Pressable accessibilityRole="button" onPress={() => (Platform.OS === "web" && typeof location !== "undefined" ? (forgetResume(), location.reload()) : void retry())} style={{ minHeight: 48, paddingHorizontal: 28, borderRadius: 12, backgroundColor: "#0C603C", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700" }}>重新載入</Text>
      </Pressable>
    </View>
  );
}

/**
 * 全站頁面堆疊與上方標題列。標題列高度＝固定的 barHeight＋手機上方的安全區（瀏海、狀態列）；
 * 網頁在 iPhone 以 App 方式開啟時畫面會延伸到狀態列底下，所以要把這一塊算進標題列高度，標題與分享鈕才不會被時間、訊號蓋住。
 */
function AppStack() {
  const { c } = useTheme();
  return (
    <Stack
            screenOptions={{
              // 全站上方返回工具列只用一個元件 TopBar（src/ui/top-bar.tsx）：頁面用 Stack.Screen／PageHeader 設定的 title 與 headerRight 會傳給它。
              // 設定功能頁（功能總表 features/settings/menu.ts 裡的頁面）在工具列正下方多一排「同組分頁」（杜杜龍 2026-12-08 設定頁整合）；其他頁面不受影響。
              // 功能權限模組（杜杜龍 2026-12-10）：登記在權限總表（launch contract/perm.ts 的 PERM_PAGES）的設定功能頁，工具列右邊多一顆「編輯」（只有超級管理員看得到），
              // 下面多一條權限編輯列；頁面本身不用寫任何程式。
              header: ({ options, route }) => {
                const own = options.headerRight?.({ canGoBack: true });
                const perm = permPageOf(route.name);
                return (
                  <>
                    <TopBar
                      title={typeof options.title === "string" ? options.title : ""}
                      right={perm ? (
                        <>
                          {own}
                          <PermEditButton route={route.name} />
                        </>
                      ) : (
                        own
                      )}
                      backTo={(options as { backTo?: string }).backTo}
                      backAlways={(options as { backAlways?: boolean }).backAlways}
                      safeTop
                    />
                    <SettingsGroupTabs route={route.name} />
                    {findSettingsRoute(route.name) ? <GuardBanner bar /> : null}
                    {perm ? <PermEditBar route={route.name} /> : null}
                  </>
                );
              },
              contentStyle: { backgroundColor: c.background },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "寰宇行動大學" }} />
            <Stack.Screen name="course/[id]" options={{ title: "課程介紹" }} />
            <Stack.Screen name="review-invite/[token]" options={{ title: "審核人員邀請" }} />
            <Stack.Screen name="my-lists" options={{ title: "我的最愛" }} />
            <Stack.Screen name="my-list/[id]" options={{ title: "清單設定" }} />
            <Stack.Screen name="admin/content-gate" options={{ title: "非寰宇可瀏覽內容" }} />
            <Stack.Screen name="admin/list-unlocks" options={{ title: "清單解鎖設定" }} />
            <Stack.Screen name="[slug]" options={{ title: "課程" }} />
            <Stack.Screen name="series/[name]" options={{ title: "課程" }} />
            <Stack.Screen name="recipe/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="learn/[courseId]/[lessonId]" options={{ title: "上課" }} />
            <Stack.Screen name="admin/list-rules" options={{ title: "課程排序與條件" }} />
            <Stack.Screen name="admin/short-rules" options={{ title: "教材自動分類規則" }} />
            <Stack.Screen name="admin/backups" options={{ title: "備份還原" }} />
            <Stack.Screen name="admin/stats" options={{ title: "統計分析" }} />
            <Stack.Screen name="admin/reg-stats" options={{ title: "報名人數統計" }} />
            <Stack.Screen name="admin/reviewer-rules" options={{ title: "審核人員" }} />
            <Stack.Screen name="admin/cloud-usage" options={{ title: "額度與花費" }} />
            <Stack.Screen name="admin/overview" options={{ title: "全站統計總覽" }} />
            <Stack.Screen name="admin/usage" options={{ title: "使用統計" }} />
            <Stack.Screen name="admin/keywords" options={{ title: "關鍵字管理" }} />
            <Stack.Screen name="admin/short-links" options={{ title: "短網址" }} />
            <Stack.Screen name="admin/sharers" options={{ title: "分享者與會員綁定" }} />
            <Stack.Screen name="admin/account-merge" options={{ title: "會員帳號合併" }} />
            <Stack.Screen name="admin/people-book" options={{ title: "人名簿" }} />
            <Stack.Screen name="admin/app-settings" options={{ title: "APP 數值設定" }} />
            <Stack.Screen name="admin/notice-delivery" options={{ title: "通知寄送設定" }} />
            <Stack.Screen name="admin/share-defaults" options={{ title: "分享預設值" }} />
            <Stack.Screen name="admin/editors" options={{ title: "小編管理" }} />
            <Stack.Screen name="admin/staff-roles" options={{ title: "會員職務指派" }} />
            <Stack.Screen name="admin/assist" options={{ title: "協助窗口管理" }} />
            <Stack.Screen name="admin/couples" options={{ title: "夫妻管理" }} />
            <Stack.Screen name="admin/assist-members" options={{ title: "我負責的會員" }} />
            <Stack.Screen name="admin/perms" options={{ title: "功能權限設定" }} />
            <Stack.Screen name="admin/feature-flags" options={{ title: "預覽版與功能開關" }} />
            <Stack.Screen name="admin/space-settings" options={{ title: "Line雲端頻道演算法" }} />
            <Stack.Screen name="admin/reels-settings" options={{ title: "首頁短影音設定" }} />
            <Stack.Screen name="admin/reels-tune" options={{ title: "短影音播放頻率" }} />
            <Stack.Screen name="admin/reels-rec" options={{ title: "短影音推薦" }} />
            <Stack.Screen name="admin/reels-stats" options={{ title: "短影音成效" }} />
            <Stack.Screen name="admin/ui-templates" options={{ title: "介面樣式" }} />
            <Stack.Screen name="space" options={{ title: "Line雲端頻道" }} />
            <Stack.Screen name="admin/line-replies" options={{ title: "LINE 自動回覆" }} />
            <Stack.Screen name="admin/ai-models" options={{ title: "AI 中心" }} />
            <Stack.Screen name="admin/ai-text" options={{ title: "AI 辨識與整理" }} />
            <Stack.Screen name="admin/attach-icons" options={{ title: "附件圖示" }} />
            <Stack.Screen name="admin/cover-rules" options={{ title: "影片封面規則" }} />
            <Stack.Screen name="admin/cover-ai" options={{ title: "AI 挑封面" }} />
            <Stack.Screen name="admin/file-formats" options={{ title: "檔案下載格式" }} />
            <Stack.Screen name="admin/unused-images" options={{ title: "沒人在用的圖與檔案" }} />
            <Stack.Screen name="admin/elder-features" options={{ title: "至尊模式功能總覽" }} />
            <Stack.Screen name="admin/name-rules" options={{ title: "人名關聯規則" }} />
            <Stack.Screen name="admin/series-cards" options={{ title: "系列卡" }} />
            <Stack.Screen name="admin/mini-bubble-rules" options={{ title: "小圓圖規則" }} />
            <Stack.Screen name="achievements" options={{ title: "學習成就" }} />
            <Stack.Screen name="mode" options={{ title: "至尊模式" }} />
            <Stack.Screen name="admin/achievements" options={{ title: "徽章任務設定" }} />
            <Stack.Screen name="admin/brand-logos" options={{ title: "品牌 Logo" }} />
            <Stack.Screen name="admin/file-cats" options={{ title: "分類圖片" }} />
            <Stack.Screen name="admin/file-tag-links" options={{ title: "檔案標籤圖示與網址" }} />
            <Stack.Screen name="admin/tag-requests" options={{ title: "標籤申請" }} />
            <Stack.Screen name="admin/list-cover-bgs" options={{ title: "清單封面底圖" }} />
            <Stack.Screen name="admin/synonyms" options={{ title: "搜尋關聯詞" }} />
            <Stack.Screen name="admin/search-settings" options={{ title: "搜尋與 AI 設定" }} />
            <Stack.Screen name="admin/source-lab" options={{ title: "影片來源測試" }} />
            <Stack.Screen name="admin/source-lab-reel" options={{ title: "短影音試播", headerShown: false }} />
            <Stack.Screen name="admin/video-dups" options={{ title: "重複影片" }} />
            <Stack.Screen name="admin/owner-watch" options={{ title: "主動提醒" }} />
            <Stack.Screen name="admin/youtube-syncs" options={{ title: "同步影片清單" }} />
            <Stack.Screen name="admin/drive-syncs" options={{ title: "同步雲端資料夾" }} />
            <Stack.Screen name="admin/schedule-progress" options={{ title: "課表上傳進度" }} />
            <Stack.Screen name="admin/page-syncs" options={{ title: "同步網頁檔案" }} />
            <Stack.Screen name="admin/thumbnails" options={{ title: "Cloudflare即時縮圖" }} />
            <Stack.Screen name="admin/storage" options={{ title: "儲存空間管理" }} />
            <Stack.Screen name="admin/locker-stats" options={{ title: "會員空間統計" }} />
            <Stack.Screen name="admin/locker-settings" options={{ title: "Line儲存櫃設定" }} />
            <Stack.Screen name="admin/locker-quota" options={{ title: "儲存櫃資格與容量" }} />
            <Stack.Screen name="admin/locker-level-bonus" options={{ title: "年資容量獎勵" }} />
            <Stack.Screen name="admin/transcribe-quota" options={{ title: "AI 逐字稿額度" }} />
            <Stack.Screen name="admin/yt-audio" options={{ title: "YouTube 取得聲音" }} />
            <Stack.Screen name="admin/tr-audio" options={{ title: "逐字稿音檔容量" }} />
            <Stack.Screen name="admin/files" options={{ title: "檔案下載管理" }} />
            <Stack.Screen name="admin/media-tr" options={{ title: "逐字稿批次" }} />
            <Stack.Screen name="admin/glossary" options={{ title: "逐字稿詞庫" }} />
            <Stack.Screen name="admin/tr-edits" options={{ title: "逐字稿改錯字審核" }} />
            <Stack.Screen name="admin/chat-secretary" options={{ title: "聊天秘書" }} />
            <Stack.Screen name="admin/chat-amg-centers" options={{ title: "會後會優先的中心" }} />
            <Stack.Screen name="chat/secretary" options={{ title: "寰宇總部廣播系統", headerShown: false }} />
            <Stack.Screen name="chat/broadcast" options={{ title: "群發訊息" }} />
            <Stack.Screen name="admin/media-tr-settings" options={{ title: "逐字稿批次設定" }} />
            <Stack.Screen name="admin/line-menu" options={{ title: "LINE 選單" }} />
            <Stack.Screen name="admin/open-guide" options={{ title: "LINE 引導頁" }} />
            <Stack.Screen name="admin/line-undo" options={{ title: "LINE 收回設定" }} />
            <Stack.Screen name="admin/locker-rules" options={{ title: "Line儲存櫃規則" }} />
            <Stack.Screen name="admin/line-binds" options={{ title: "LINE 綁定狀況" }} />
            <Stack.Screen name="admin/parking-lists" options={{ title: "停車場清單" }} />
            <Stack.Screen name="admin/locker-exceptions" options={{ title: "儲存櫃權限例外" }} />
            <Stack.Screen name="comments/[courseId]" options={{ title: "留言板" }} />
            <Stack.Screen name="orders/index" options={{ title: "報名紀錄" }} />
            <Stack.Screen name="admin/orders/index" options={{ title: "報名審核" }} />
            <Stack.Screen name="admin/orders/[id]" options={{ title: "審核報名" }} />
            <Stack.Screen name="settings/notifications" options={{ title: "通知設定" }} />
            <Stack.Screen name="settings/captions" options={{ title: "字幕設定" }} />
            <Stack.Screen name="settings/reels-play" options={{ title: "短影音播放" }} />
            <Stack.Screen name="settings/my-glossary" options={{ title: "我的關鍵字庫" }} />
            <Stack.Screen name="settings/badge-set" options={{ title: "我的獎章樣式" }} />
            <Stack.Screen name="settings/notice-log" options={{ title: "發送紀錄" }} />
            <Stack.Screen name="admin/quotes" options={{ title: "編輯學習金句" }} />
            <Stack.Screen name="admin/comments" options={{ title: "留言檢舉" }} />
            <Stack.Screen name="admin/mux-picker" options={{ title: "從 Mux 選擇影片" }} />
            <Stack.Screen name="auth/done" options={{ headerShown: false }} />
            <Stack.Screen name="auth/google" options={{ headerShown: false }} />
            <Stack.Screen name="auth/sso" options={{ headerShown: false }} />
    </Stack>
  );
}

/**
 * 網頁（iPhone 以 App 方式開啟）狀態列底下的底色：畫面延伸到狀態列底下時，塗上品牌深綠，
 * 讓白色的時間、訊號清楚可讀，也不會跟標題列混在一起。手機沒有這塊安全區時不顯示。
 */
/**
 * 全站最上方的提示橫條（檢視身份、預覽版）讓開手機／平板的狀態列（杜杜龍 2026-12-21 iPad 截圖：橫條被狀態列擋住）。
 * 有橫條時：橫條往下讓出狀態列高度，下面的頁面（工具列）就不再自己讓一次（上方安全區當成 0），避免中間多一塊空白。
 */
function TopBannerArea({ banners, children }: { banners: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [on, setOn] = useState(false);
  return (
    <>
      <View style={{ paddingTop: on ? insets.top : 0 }}>
        <View onLayout={(e) => setOn(e.nativeEvent.layout.height > 0)}>{banners}</View>
      </View>
      <SafeAreaInsetsContext.Provider value={on ? { ...insets, top: 0 } : insets}>{children}</SafeAreaInsetsContext.Provider>
    </>
  );
}

function StatusBarCover() {
  const h = useStatusBarHeight();
  const { c } = useTheme();
  const { large } = useLayout();
  if (Platform.OS !== "web" || h <= 0) return null;
  // 平板（杜杜龍 2026-11-20）：狀態列底下用頁面底色，不要一塊深綠壓在工具列上方。
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: h, backgroundColor: large ? c.background : "#2F5D3A", zIndex: 1000 }} />;
}

/** 閒置時預先載入底部五個分頁的程式檔（不切換畫面、不抓資料）。 */
function warmTabChunks(): () => void {
  if (Platform.OS !== "web") return () => undefined;
  let t: ReturnType<typeof setTimeout> | undefined;
  let off = false;
  // 等首頁短影音第一支動了再預載（杜杜龍 2026-12-22）：預載的分頁會一起抓十幾種資料，跟短影音搶網路，第一次進首頁的瓢蟲會轉比較久。
  // 不是從首頁打開的不用等它，6 秒後就開始。
  // 杜杜龍 2026-12-23「第一支優先」：以前第一支一動，四個分頁就同時開始抓（同一秒 30 幾個請求），第一支的影片反而搶不到網路又卡住。
  // 現在等它先順順播 2.5 秒，再一頁一頁來、中間各隔 1.2 秒；先點進哪一頁，那一頁照常馬上載入。
  const jobs: (() => void)[] = [
    ...["/courses", "/me", "/notices", "/learning"].map((href) => () => {
      // 現在所在的分頁不預載：預載會把這一頁的網址參數清掉（杜杜龍 2026-12-07：「我」頁的 ?tab= 被吃掉）。
      if (window.location.pathname === href) return;
      try {
        router.prefetch(href as never);
      } catch {
        /* 預載失敗不影響使用，點進去時照常載入 */
      }
    }),
    reelsAhead, // 還沒進過短影音的裝置：先備好第一批，第一次按「短影音」直接播（杜杜龍 2026-12-23）
  ];
  const next = () => {
    if (off) return;
    jobs.shift()?.();
    if (jobs.length) t = setTimeout(next, 1200);
  };
  void afterFirstFeed(window.location.pathname === "/" ? undefined : 6000).then(() => {
    if (!off) t = setTimeout(next, window.location.pathname === "/" ? 2500 : 400);
  });
  return () => {
    off = true;
    if (t) clearTimeout(t);
  };
}

/** 開站的黑底瓢蟲等待畫面（只蓋首頁，lib/first-feed.ts）：不在首頁就拿掉；首頁由短影音頁自己拿掉，最多蓋 12 秒。 */
function BootWaitGuard() {
  const path = usePathname();
  useEffect(() => {
    if (path !== "/") return dropBootWait();
    const t = setTimeout(dropBootWait, 12_000);
    return () => clearTimeout(t);
  }, [path]);
  return null;
}

const IN_GUIDE = guideOn(); // 開站當下判斷一次

/**
 * 在 LINE 等 App 的內建瀏覽器打開任何網址，都只顯示「花園大門」引導頁（杜杜龍 2026-12-23，取代原本最上方的紅色警示條）；
 * 後面的頁面完全不載入、不讀資料。
 */
export default function RootLayout() {
  return IN_GUIDE ? <OpenGuide /> : <AppLayout />;
}

function AppLayout() {
  const { scheme, c } = useTheme();
  useEffect(() => installVisitTracking(), []);
  useEffect(() => installNoPageZoom(), []);
  useEffect(() => installNoAutofill(), []); // 鍵盤上方不跳密碼／信用卡／地址自動填入（杜杜龍 2026-12-15）
  useEffect(() => installBottomGap(), []);
  useEffect(() => installWebPullRefresh(), []);
  useEffect(() => installStableScrollbar(), []);
  // 網頁版：開站後稍等，把其他分頁的程式檔先載入（每個分頁是獨立檔案，手機網路慢時第一次點進去會空白一陣子，杜杜龍 2026-11-22 回報）。
  useEffect(() => warmTabChunks(), []);
  // 至尊模式切換或改字體大小（lib/elder-mode.ts）：重建頁面，已經畫好的字才會換成新大小（杜杜龍 2026-11-24）。
  const elderV = useElderVersion();
  useEffect(() => trackScroll(), []);
  // 字體倍數改變、頁面重建後，捲回原本的位置（不要跳回頁首）。
  useEffect(() => (elderV > 0 ? restoreScroll() : undefined), [elderV]);
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: c.accent, background: c.background, card: c.surface, text: c.text, border: c.border },
  };
  return (
    <SafeAreaProvider>
      {/* iPhone 上方多留一點，工具列按鈕才好按（杜杜龍 2026-12-22）。 */}
      <IphoneTopInset>
      <AppGate>
      <SessionProvider>
        <UiConfigProvider>
        <CenterNamesProvider>
        <ThemeProvider value={navTheme}>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          <View style={{ flex: 1, backgroundColor: c.background }}>
          <NavTrailRecorder />
          <BootWaitGuard />
          <TopBannerArea
            banners={
              <>
                {/* 檢視身份（超級管理員用別人的身份看畫面）時，全站最上方的橘色提示＋結束檢視。 */}
                <ViewAsBanner />
                {/* 預覽版：全站最上方橘色橫條＋離開（杜杜龍 2026-12-13）。 */}
                <PreviewBanner />
              </>
            }
          >
          <View style={{ flex: 1 }} key={`elder-${elderV}`}>
          <AppStack />
          <TopBarShadow />
          {/* 全站上傳狀態列：上方工具列正下方、每一頁都看得到，離開聊天室也繼續傳（杜杜龍 2026-12-18）。 */}
          <UploadStatusBar />
          {/* 教材檔案（PPT、PDF…）站內檢視視窗，全站只有一個（杜杜龍 2026-12-18）。 */}
          {/* 同一部裝置只登入一次（串接指令 2026-12-15.4）：加入主畫面的 App 帶著登入過去。 */}
          <InstallManifest />
          {/* 會員裝置登記（杜杜龍 2026-12-22）：背景記下瀏覽器與手機型號，排除程式問題用。 */}
          <DeviceReport />
          </View>
          </TopBannerArea>
          <UpdateNotice />
          <BottomBar />
          <PlayerLayer />
          <PermHost />
          <ConfirmSheetHost />
          <FilePlayHost />
          <TitleSyncDaily />
          <FlashHost />
          <KeyboardBarHost />
          <StatusBarCover />
          <InviteCodeSync />
          <CaptionStyleSync />
          {/* 上方浮動「安裝」橫幅（每換一頁滑下來，直到安裝）＋安裝後第一次開啟請開手機通知（杜杜龍 2026-12-15）。 */}
          <InstallBanner />
          <FirstOpenPush />
          {/* App 開著時的即時提醒橫幅＋通知登記自動修復（杜杜龍 2026-12-23）。 */}
          <NoticeLive />
          </View>
        </ThemeProvider>
        </CenterNamesProvider>
        </UiConfigProvider>
      </SessionProvider>
      </AppGate>
      </IphoneTopInset>
    </SafeAreaProvider>
  );
}
