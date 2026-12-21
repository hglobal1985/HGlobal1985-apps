import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { AUTO_FRAME_OFFSET, FRAME_CRON, FRAME_RETRY_HOURS, type CoverRuleFailed, type CoverRulesStatus } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { formatDuration } from "@/features/uploads/hms";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, Fold, Icon, LoadingView, Screen } from "@/ui";

/** 秒數寫成「1:23:45.50」（有小數才顯示到百分之一秒）。 */
const timeText = (sec: number) => `${formatDuration(Math.floor(sec))}${sec % 1 ? `.${String(Math.round((sec % 1) * 100)).padStart(2, "0")}` : ""}`;
const whenText = (ms: number) => {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const retryText = FRAME_RETRY_HOURS.map((h, i) => `${i === FRAME_RETRY_HOURS.length - 1 ? "之後每 " : ""}${h >= 24 ? `${h / 24} 天` : `${h} 小時`}`).join("、");

/** 三個順位（杜杜龍 2026-12-10 定的）：畫面上的說明只寫在這裡。 */
const STEPS = (s: CoverRulesStatus) => [
  { no: "1", title: "你指定的那一格", body: "編輯教材時，在時間軸把紅線停在喜歡的畫面，按「設為封面圖」。系統記住那一秒，最先抓。", count: `${s.picked} 堂` },
  { no: "2", title: "AI 挑的那一格", body: "沒有指定時，AI 從影片裡平均抽幾格畫面評分（臉清楚、表情自然、畫面清晰、字卡加分、沒被擋住），自動用第 1 名，編輯可以從前 5 名改選（設定 › AI 挑封面）。", count: "見 AI 挑封面頁" },
  { no: "3", title: `還沒挑好：自動抓「開始時間＋${AUTO_FRAME_OFFSET} 秒」`, body: `沒有指定時，系統自動抓開始時間往後 ${AUTO_FRAME_OFFSET} 秒的畫面（沒有開始時間＝第 ${AUTO_FRAME_OFFSET} 秒；剪輯區間不到 ${AUTO_FRAME_OFFSET} 秒＝區間正中間；影片本身更短＝影片正中間）。`, count: `${s.auto} 堂` },
  { no: "4", title: "影片連結的預設縮圖", body: "還在排隊、或抓不到的時候，先用影片連結自己的縮圖（YouTube 的縮圖；Mux 由伺服器即時給同一秒的縮圖）。", count: `目前 ${s.fallback} 堂` },
];

/**
 * 設定 › 影片封面規則（超級管理員，杜杜龍 2026-12-10「納入設定頁，不需要提供修改功能，單純讓我檢視狀態」）：
 * YouTube、Mux 影片封面圖的三個順位、目前各狀態的數量、排程節奏與抓不到的影片。這一頁只能看；規則寫在 contract（autoFrameSecond、FRAME_CRON、FRAME_RETRY_HOURS），改規則這頁自動跟著變。
 */
export default function CoverRulesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/cover-rules");
  const { data, error, loading, reload } = useApi<CoverRulesStatus>(can ? "/admin/cover-rules" : null);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看影片封面規則" />
      </Screen>
    );
  if (loading && !data) return <LoadingView />;
  if (error || !data) return <ErrorView message={error ?? "讀取失敗"} onRetry={reload} />;
  const runs = Math.ceil(data.waiting / FRAME_CRON.perRun);
  const etaHours = Math.round(((runs * FRAME_CRON.everyMin) / 60) * 10) / 10;
  const stats: { label: string; value: string; tone?: "danger" }[] = [
    { label: "影片總數", value: `${data.total} 堂（YouTube ${data.youtube}・Mux ${data.mux}）` },
    { label: "已抓好", value: `${data.ready} 堂` },
    { label: "排隊中", value: data.waiting ? `${data.waiting} 堂（順利的話約 ${etaHours < 1 ? "1 小時內" : `${etaHours} 小時`}抓完）` : "0 堂" },
    { label: "抓不到、等重試", value: `${data.failed} 堂`, tone: data.failed ? "danger" : undefined },
    { label: "有上傳封面圖", value: `${data.uploaded} 堂（先顯示上傳的那一張）` },
  ];
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        這一頁只能看、不能改。影片（YouTube、Mux）的章節與教材，封面圖依下面四個順位決定；有手動上傳封面圖的，一律先顯示上傳的那一張。
      </AppText>
      <Fold title="封面圖順位" subtitle={`① 指定的那一格 → ② AI 挑的 → ③ 開始時間＋${AUTO_FRAME_OFFSET} 秒 → ④ 連結預設縮圖`}>
        {STEPS(data).map((st) => (
          <View key={st.no} style={styles.step}>
            <View style={[styles.no, { backgroundColor: c.accent }]}>
              <AppText variant="callout" style={{ color: "#fff", fontWeight: "800" }}>
                {st.no}
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {st.title}
                <AppText variant="caption" tone="muted">{`　${st.count}`}</AppText>
              </AppText>
              <AppText variant="caption" tone="muted">
                {st.body}
              </AppText>
            </View>
          </View>
        ))}
      </Fold>
      <Fold title="目前狀態" subtitle={`已抓好 ${data.ready}／${data.total}・排隊 ${data.waiting}・抓不到 ${data.failed}`}>
        {stats.map((s) => (
          <View key={s.label} style={styles.stat}>
            <AppText variant="callout" style={{ width: 112 }}>
              {s.label}
            </AppText>
            <AppText variant="callout" style={{ flex: 1, fontWeight: "700", color: s.tone === "danger" ? c.danger : c.text }}>
              {s.value}
            </AppText>
          </View>
        ))}
      </Fold>
      <Fold title="什麼時候抓" subtitle={`每 ${FRAME_CRON.everyMin} 分鐘一輪，一輪最多 ${FRAME_CRON.perRun} 張`}>
        {[
          "存檔時改了影片、開始／結束時間，或按了「設為封面圖」：馬上在背景抓那一堂（約 1 分鐘內更新）。",
          `其他的由排程補抓：每 ${FRAME_CRON.everyMin} 分鐘一輪，一輪最多 ${FRAME_CRON.perRun} 張、最多花 ${FRAME_CRON.budgetMin} 分鐘。順序：你指定的那一格 → 還沒抓過的 → 抓不到待重試的。`,
          "YouTube 擋住時整批都會失敗：一輪裡 YouTube 失敗一次，這一輪就不再抓剩下的 YouTube（Mux 照常），留到下一輪。",
          `同一支抓不到：依次隔 ${retryText}再試。改了時間就馬上重試。`,
        ].map((t) => (
          <AppText key={t} variant="caption" tone="muted">
            ・{t}
          </AppText>
        ))}
      </Fold>
      <Fold title={`抓不到的影片（${data.failed}）`} subtitle={data.failed ? "點一列打開那門課程" : "目前沒有"}>
        {data.failedList.length ? data.failedList.map((f) => <FailedRow key={f.id} f={f} />) : <AppText variant="caption" tone="muted">目前沒有抓不到的影片。</AppText>}
        {data.failed > data.failedList.length ? <AppText variant="caption" tone="muted">{`只列最近 ${data.failedList.length} 支。`}</AppText> : null}
      </Fold>
    </Screen>
  );
}

function FailedRow({ f }: { f: CoverRuleFailed }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${f.courseTitle} ${f.title}`} onPress={() => router.push({ pathname: "/course/[id]", params: { id: f.courseId } })} style={[styles.failed, { borderColor: c.border, backgroundColor: c.surface }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText variant="callout" numberOfLines={2} style={{ fontWeight: "700" }}>
          {f.title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {f.courseTitle}
        </AppText>
        <AppText variant="caption" tone="muted">{`${f.mediaType === "mux" ? "Mux" : "YouTube"}・第 ${timeText(f.second)}・失敗 ${f.tries} 次${f.at ? `・最後 ${whenText(f.at)}` : ""}`}</AppText>
      </View>
      <Icon name="chevron-forward" size={20} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingVertical: space.xs },
  no: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 2 },
  stat: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, paddingVertical: 4 },
  failed: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, minHeight: 56 },
});
