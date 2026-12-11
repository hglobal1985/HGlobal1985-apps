import { StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { BUBBLE_RULES } from "@/features/player/bubble";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, Fold, Screen } from "@/ui";

/**
 * 設定 › 小圓圖規則（超級管理員，杜杜龍 2026-12-11「列入設定頁，只能查看不能修改」）：
 * 迷你播放器縮成圓形小圓圖時顯示什麼的三個順位。說明文字直接讀 features/player/bubble.ts 的 BUBBLE_RULES（和實際判斷同一個檔），改規則這頁跟著變。
 */
export default function MiniBubbleRulesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/mini-bubble-rules"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看小圓圖規則" />
      </Screen>
    );
  const steps = BUBBLE_RULES.slice(0, 3);
  const common = BUBBLE_RULES.slice(3);
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        這一頁只能看、不能改。播放影片或音檔時離開課程頁會變成迷你播放器，再按「縮小」就變成圓形的小圓圖；小圓圖裡顯示什麼，依下面三個順位決定。
      </AppText>
      <Fold title="小圓圖順位" subtitle="① 分享者大頭照輪播 → ② 教材封面圖 → ③ 影片播放中的畫面">
        {steps.map((st, i) => (
          <View key={st.title} style={styles.step}>
            <View style={[styles.no, { backgroundColor: c.accent }]}>
              <AppText variant="callout" style={{ color: "#fff", fontWeight: "800" }}>
                {String(i + 1)}
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {st.title}
              </AppText>
              <AppText variant="caption" tone="muted">
                {st.body}
              </AppText>
            </View>
          </View>
        ))}
      </Fold>
      {common.map((r) => (
        <Fold key={r.title} title={r.title}>
          <AppText variant="caption" tone="muted">
            {r.body}
          </AppText>
        </Fold>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingVertical: space.xs },
  no: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 2 },
});
