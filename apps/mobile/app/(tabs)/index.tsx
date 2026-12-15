import { useViewAsEdit } from "@/features/view-as/view-as";
import { SelfInfoCard } from "@/features/me/self-info-card";
import { useFocusEffect } from "expo-router";
import { byRecentOpen, inLearning, stillLearning } from "@/lib/course-opens";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Announcement, type CourseSummary, type HomeEdm } from "@/api/client";
import { centerTitle } from "@/features/format";
import { HomeBroadcastSheet } from "@/features/broadcast/broadcast-zone";
import { useProfileGate } from "@/features/profile-gate";
import { HOME_INFO_SPACE, HomeRail, type RailCourse } from "@/features/courses/home-rail";
import { useApi, useSession } from "@/state/session";
import { useModeProfile } from "@/lib/app-mode";
import { ElderSearch } from "@/features/elder/elder-search";
import { useUiConfig } from "@/state/ui-config";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { maxContentWidth, radius, space } from "@/theme/tokens";
import { usePullRefresh } from "@/ui/pull-refresh";
import { isSuperAdmin } from "@/lib/roles";
import { useFeature } from "@/lib/app-mode";
import { AppText, BrandTitle, ErrorView, InstallCard, LoginPrompt, LoadingView, Ticker } from "@/ui";

/**
 * 首頁：固定一頁、不上下捲動。上方置中顯示大標題與會員頭像＋姓名（點擊進入會員中心編輯基本資料）、跑馬燈公告，下方左右兩個直式區塊（繼續學習、推薦課程），
 * 各自可以原地左右滑動瀏覽課程海報（EDM 本身，沒有 EDM 就用課程名稱）。推薦課程只顯示符合會員獎銜、尚未報名的課程。
 */
// 每次登入只彈一次（登出後再登入會再提示）。

/** 首頁：至尊模式（杜杜龍 2026-11-24）改成大搜尋框＋大麥克風（features/elder/elder-search.tsx）；超派模式照舊。 */
/** 首頁兩個區塊各顯示幾個（杜杜龍 2026-12-15）。 */
const HOME_PICK = 6;
/** 依 seed 固定地隨機挑 n 個（同一次進入畫面重畫不會換；重新進入首頁換新的 seed）。 */
function pickRandom<T>(list: T[], n: number, seed: number): T[] {
  if (list.length <= n) return list;
  let s = Math.floor(seed * 2147483647) || 1;
  const rand = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [a[i], a[k]] = [a[k]!, a[i]!];
  }
  return a.slice(0, n);
}

export default function HomeRoute() {
  return useModeProfile().home === "voice" ? <ElderSearch mode="home" /> : <HomeScreen />;
}

function HomeScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // 大螢幕（杜杜龍 2026-11-18）：內容放寬到 960、左右留白加大；海報區在 HomeRail 依欄寬保留足夠高度（橫放時頁面可往下捲，不把海報裁成扁條）。
  const lay = useLayout();
  // 首頁一律一頁顯示、不上下捲動（杜杜龍永久指示）：橫式（寬 > 高，平板、手機、電腦都一樣）標題與會員資料並排成一行；
  // 直式維持兩行，並依視窗比例放大（寬度越大放越大，上限 1.55 倍）。
  const landscape = lay.width > lay.height;
  const shortLand = landscape && lay.height < 500; // 手機橫放：空間很矮，隱藏安裝提醒與備註
  const k = landscape ? Math.max(0.75, Math.min(1, lay.height / 600)) : lay.large ? 1.15 : 1; // 字體本身的放大由 lib/global-scale.ts 統一處理，這裡只調標題區比例
  const { member } = useSession();
  const adminEdit = useFeature("adminEdit");
  const { data, error, reload } = useApi<CourseSummary[]>("/courses");
  const [quote, setQuote] = useState<string | null>(null);
  // 每次進入首頁換一組隨機（杜杜龍 2026-12-15：繼續學習、推薦課程各只顯示 6 個，每次進入都隨機選 6 個）。
  const [seed, setSeed] = useState(() => Math.random());
  // 版面太擠（上面的安裝提醒、公告占掉空間）時，先隱藏左右海報下方的資訊；使用者關掉提醒騰出空間後自動恢復（杜杜龍 2026-11-19）。
  // 判斷用「顯示資訊時海報還剩多高」：已隱藏時要扣掉資訊區的高度；加 12px 緩衝避免在邊界來回閃動。
  // 首頁一頁顯示：外層高度固定為「畫面可用高度」，裡面的海報區才會依剩餘空間自動縮放（沒有固定高度時，海報會把版面撐高、擠掉下方資訊）。
  const [viewH, setViewH] = useState(0);
  const stageH = useRef({ a: 0, b: 0 });
  const [tight, setTight] = useState(false);
  const reportStage = (key: "a" | "b") => (h: number) => {
    stageH.current[key] = h;
    const hs = [stageH.current.a, stageH.current.b].filter((x) => x > 0);
    if (!hs.length) return;
    const stage = Math.min(...hs);
    setTight((prev) => (prev ? stage - HOME_INFO_SPACE < HOME_MIN_POSTER + 12 : stage < HOME_MIN_POSTER));
  };
  const gate = useProfileGate(member);
  const viewAsEdit = useViewAsEdit(); // 檢視身份時點名片＝幫他改基本資料（杜杜龍 2026-12-15）
  const refreshControl = usePullRefresh(); // 首頁也能下拉：立刻更新名字旁的獎銜標籤
  // 每次進入首頁換一則學習金句。
  useFocusEffect(
    useCallback(() => {
      setSeed(Math.random());
      api<{ text: string | null }>("GET", "/quotes/random")
        .then((r) => setQuote(r.text))
        .catch(() => undefined);
    }, []),
  );
  const { config } = useUiConfig();
  const notices = useApi<Announcement[]>("/announcements", { early: true });
  const [noticeOpen, setNoticeOpen] = useState<{ id?: string; add?: boolean } | null>(null); // 點跑馬燈：超級管理員直接修改點到的那則；其他人看完整公告清單
  const courses = data ?? [];
  const mineAll = courses
    // 與「學習中」同一份判斷（lib/course-opens.ts：已開通或播放超過 1%；純教材播放過也算，杜杜龍 2026-12-10）；還沒學完的在前，同一組依最近一次開啟。
    .filter(inLearning)
    .sort((a, b) => Number(stillLearning(b)) - Number(stillLearning(a)) || byRecentOpen(a, b));
  const mine = pickRandom(mineAll, HOME_PICK, seed);
  // 推薦課程（杜杜龍 2026-12-15，取代原本「符合獎銜、尚未報名的課程」）：一律只顯示「和我相同中心」的中心 EDM；
  // 沒有設定中心的會員與訪客＝各中心的 EDM 隨機挑。綁了課程的 EDM 點了進那門課；只有圖片的點了進那個中心的頁面。
  // 「設定 > APP 數值設定」的推薦規則只剩「隱藏已結束」還有用（全部都過期時照樣顯示，不留空白）。
  const rules = config.app.rec;
  const myCenter = (member?.center ?? "").trim();
  const edms = useApi<HomeEdm[]>(`/home/edms${myCenter ? `?center=${encodeURIComponent(myCenter)}` : ""}`);
  const today = new Date().toISOString().slice(0, 10);
  const byId = new Map(courses.map((x) => [x.id, x]));
  const centerLabel = new Map(courses.filter((x) => x.hostCenter).map((x) => [x.hostCenter!.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(), x.hostCenter!]));
  const edmAll = edms.data ?? [];
  const fresh = rules.hideEnded ? edmAll.filter((e) => !e.eventDate || e.eventDate >= today) : edmAll;
  const edmItems: RailCourse[] = (fresh.length ? fresh : edmAll).map((e) => {
    const course = e.courseId ? byId.get(e.courseId) : undefined;
    const center = (myCenter && centerLabel.size === 0 ? myCenter : centerLabel.get(e.centerKey)) ?? (myCenter || e.centerKey);
    const href = e.courseId ? `/course/${e.courseId}` : { pathname: "/courses" as const, params: { center } };
    // 綁的課程在我的課程清單裡：下方照常顯示課程資訊；不在（看不到）或沒有綁課程：只寫中心名稱與日期。
    return { ...((course ?? { id: `edm:${e.id}` }) as CourseSummary), rail: { key: `edm:${e.id}`, edmUrl: e.url, href, caption: centerTitle(center), date: e.eventDate, bare: !course } };
  });
  const recommended = pickRandom(edmItems, HOME_PICK, seed + 0.5);
  return (
    <>
    {gate.element}
    {viewAsEdit.element}
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} onLayout={(e) => setViewH(Math.floor(e.nativeEvent.layout.height))} contentContainerStyle={[styles.page, viewH > 0 ? { height: viewH } : null, { paddingTop: insets.top + space.md, paddingHorizontal: lay.large ? lay.gutter : space.md }]} refreshControl={refreshControl} alwaysBounceVertical keyboardShouldPersistTaps="handled">
      <View style={[styles.inner, lay.large ? { maxWidth: Math.min(lay.wideMax, 960), gap: space.lg } : null]}>
        <View style={[styles.head, landscape && { flexDirection: "row", justifyContent: "center", gap: space.xl }]}>
          <BrandTitle scale={k} />
          {member ? (
            <View style={landscape ? { flex: 1, maxWidth: 560 } : { width: "100%", alignItems: "center" }}>
              <SelfInfoCard member={member} scale={k} onPress={member.viewAs ? viewAsEdit.open : member.demo ? undefined : gate.open} editAvatar withPills />
            </View>
          ) : null}
        </View>
        <LoginPrompt />
        {shortLand ? null : <InstallCard dismissible />}
        {/* 公告不能關閉（杜杜龍 2026-12-15 移除右側 ✕）。 */}
        <Ticker items={(notices.data ?? []).map((n) => n.text)} everyMs={config.app.tickerSec * 1000} pauseMs={config.app.tickerPauseSec * 1000} onPress={(i) => setNoticeOpen({ id: notices.data?.[i]?.id })} />
        {/* 首頁沒有任何公告時，超級管理員看到一條虛線「＋ 新增首頁公告」（首頁公告只在這裡管理，杜杜龍 2026-12-15）。 */}
        {notices.data && !notices.data.length && isSuperAdmin(member) && adminEdit ? (
          <Pressable accessibilityRole="button" onPress={() => setNoticeOpen({ add: true })} style={{ minHeight: 48, borderWidth: 2, borderStyle: "dashed", borderColor: "#F08C00", borderRadius: radius.md, alignItems: "center", justifyContent: "center" }}>
            <AppText variant="callout" style={{ color: "#B35C00", fontWeight: "800" }}>＋ 新增首頁公告</AppText>
          </Pressable>
        ) : null}
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {!data && !error ? <LoadingView /> : null}
        {data ? (
          <View style={styles.middle}>
          <View style={[styles.rails, lay.large ? { gap: space.lg } : null]}>
            <HomeRail
              title="繼續學習"
              icon="book-outline"
              tone="green"
              courses={mine}
              scale={k}
              compact={shortLand}
              hideInfo={tight && !shortLand}
              onStageHeight={reportStage("a")}
              autoSec={config.app.homeLeftSec}
              pauseSec={config.app.homePauseSec}
              note={quote ?? undefined}
              progress
              empty={
                member ? (
                  <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
                    還沒有已報名的課程，到「寰宇大學」看看。
                  </AppText>
                ) : (
                  <>
                    <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
                      登入後顯示你已報名的課程。
                    </AppText>
                  </>
                )
              }
            />
            <HomeRail
              title="推薦課程"
              icon="sparkles-outline"
              tone="orange"
              courses={recommended}
              scale={k}
              compact={shortLand}
              hideInfo={tight && !shortLand}
              onStageHeight={reportStage("b")}
              autoSec={config.app.homeRightSec}
              pauseSec={config.app.homePauseSec}
              note={myCenter ? "顯示您中心的活動" : "隨機顯示各中心的活動"}
              empty={
                <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
                  {myCenter ? "你的中心目前還沒有活動 EDM。" : "目前還沒有活動 EDM。"}
                </AppText>
              }
            />
          </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
    {noticeOpen ? <HomeBroadcastSheet editId={noticeOpen.id} add={noticeOpen.add} onClose={() => setNoticeOpen(null)} onChanged={notices.reload} /> : null}
    </>
  );
}

/** 海報區至少要有這麼高才算夠用（太矮就先隱藏海報下方的資訊）。 */
const HOME_MIN_POSTER = 150;

const styles = StyleSheet.create({
  page: { flexGrow: 1, alignItems: "center", paddingHorizontal: space.md, overflow: "hidden" },
  inner: { width: "100%", maxWidth: maxContentWidth, gap: space.md, flex: 1 },
  head: { alignItems: "center", gap: space.sm, flexWrap: "nowrap" },
  brand: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm },
  logo: { width: 44, height: 44 },
  rails: { flex: 1, flexDirection: "row", gap: space.md, alignItems: "stretch" },
  middle: { flex: 1, paddingBottom: space.sm },
});
