import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { FEATURE_INFO, MODE_PROFILES, type FeatureKey } from "@/lib/app-mode";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, Fold, Icon, Screen } from "@/ui";

const elder = MODE_PROFILES.elder;
const superP = MODE_PROFILES.super;
const TAB_LABEL: Record<string, string> = { home: "首頁", courses: "課程", learning: "我", notices: "通知", settings: "設定" };

/** 兩種模式其他的不同（不是開關，是版面；寫在這裡給杜杜龍看）。 */
const LAYOUT_ROWS: { label: string; elder: string; super: string }[] = [
  { label: "底部選單", elder: elder.tabs.map((t) => TAB_LABEL[t]).join("、"), super: superP.tabs.map((t) => TAB_LABEL[t]).join("、") },
  { label: "首頁", elder: "大搜尋框＋大麥克風（用說的找課程）、公告、「繼續上課」與「我的中心活動」大按鈕", super: "名片、公告、繼續學習與推薦課程（同中心 EDM）輪播" },
  { label: "課程分頁", elder: "大字課程清單", super: "寰宇大學（卡片、分類、系列）" },
  { label: "課程頁", elder: "大分頁：上課、附件、介紹、留言", super: "完整課程頁" },
  { label: "上拉面板", elder: "一律改成整頁顯示", super: "從下方拉出" },
  { label: "字體大小", elder: "可以自己調（120%～220%）、可跟著手機字體", super: "固定，不跟手機字體" },
  { label: "切回另一個模式", elder: "要先確認（避免長輩誤按）", super: "直接切換" },
];

/**
 * 設定 › 至尊模式功能總覽（杜杜龍 2026-12-15「把你目前開啟的功能做一個專屬的設定頁面讓我可以查詢，不需要修改功能」）：
 * 只能看。內容直接讀 lib/app-mode.tsx 的 MODE_PROFILES 與 FEATURE_INFO，改了那裡這一頁自動跟著變，不會和實際行為對不上。
 * 共用同一份畫面、兩邊本來就一樣的功能（LINE 綁定、報名、邀請…）不是開關，列在最下面「兩邊都有」。
 */
export default function ElderFeaturesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/elder-features"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看這一頁" />
      </Screen>
    );
  const keys = Object.keys(FEATURE_INFO) as FeatureKey[];
  const on = keys.filter((k) => elder.features[k]);
  const off = keys.filter((k) => !elder.features[k]);
  const row = (k: FeatureKey, yes: boolean) => (
    <View key={k} style={[styles.row, { borderColor: c.border }]}>
      <Icon name={yes ? "checkmark-circle" : "close-circle"} size={26} color={yes ? c.accent : c.textMuted} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{FEATURE_INFO[k].label}</AppText>
        <AppText variant="caption" tone="muted">{FEATURE_INFO[k].where}</AppText>
        {!yes && FEATURE_INFO[k].why ? <AppText variant="caption" style={{ color: c.warning }}>原因：{FEATURE_INFO[k].why}</AppText> : null}
        <AppText variant="caption" tone="muted">超派模式：{superP.features[k] ? "有" : "沒有"}</AppText>
      </View>
    </View>
  );
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">這一頁只能看、不能改。至尊模式＝給長輩的大字簡易版；這裡列出和超派模式（完整版）比起來，哪些功能有開、哪些沒開。要調整請直接跟 AI 說。</AppText>
      <Fold title={`至尊模式有開的功能（${on.length}）`} defaultOpen>
        {on.map((k) => row(k, true))}
      </Fold>
      <Fold title={`至尊模式沒開的功能（${off.length}）`} defaultOpen>
        {off.map((k) => row(k, false))}
      </Fold>
      <Fold title="版面的不同">
        {LAYOUT_ROWS.map((r) => (
          <View key={r.label} style={[styles.row, { borderColor: c.border, flexDirection: "column", alignItems: "stretch" }]}>
            <AppText variant="headline">{r.label}</AppText>
            <AppText variant="callout">至尊：{r.elder}</AppText>
            <AppText variant="caption" tone="muted">超派：{r.super}</AppText>
          </View>
        ))}
      </Fold>
      <Fold title="兩邊都有（共用同一份畫面）">
        <AppText variant="callout">報名課程與報名紀錄、通知、學習中、上台、我的團隊、我的名片、邀請註冊、Line儲存櫃（含 LINE 連結綁定）、會員資料（含會員編號與「我不知道我的會員編號」）、問題回報鈕（至尊版放大）、首頁公告。</AppText>
      </Fold>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
});
