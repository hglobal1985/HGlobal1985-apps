import { useEffect, useState } from "react";
import { trackFeature } from "@/lib/feature-track";
import { StyleSheet, View } from "react-native";
import type { Achievement } from "@/api/client";
import { conditionText } from "@/features/achievements/text";
import { dateOnly } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { BadgeIcon } from "@/features/achievements/badge-icon";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, LoadingView } from "@/ui";

/** 「我」頁的「成就」格（原學習成就頁，杜杜龍 2026-12-07 併入「我」、舊頁永久移除）：達成條件就會獲得徽章；還沒達成的顯示目前進度。 */
export function AchievementsPanel() {
  const { c } = useTheme();
  const { member } = useSession();
  // 徽章卡一列幾張：手機 2 張、平板 3 張、寬螢幕 4～5 張（杜杜龍 2026-11-18 大螢幕版面）。
  const lay = useLayout();
  const perRow = lay.size === "compact" ? 2 : lay.size === "medium" ? 3 : lay.width >= 1180 ? 5 : 4;
  const [gridW, setGridW] = useState(0);
  const cardW = gridW ? Math.floor((gridW - space.sm * (perRow - 1)) / perRow) : "48.5%";
  const { data, error, reload } = useApi<Achievement[]>(member ? "/me/achievements" : null);
  useEffect(() => (member ? trackFeature("achievements_view") : undefined), [member]);
  const earned = (data ?? []).filter((a) => a.earned);
  return (
    <View style={{ gap: space.md }}>
      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {!data && !error ? <LoadingView /> : null}
      {data ? (
        <AppText variant="title">
          已取得 {earned.length} 枚徽章
        </AppText>
      ) : null}
      {data && !data.length ? <EmptyState icon="trophy-outline" title="目前還沒有徽章" body="管理員設定徽章後，達成條件就能獲得。" /> : null}
      <View style={styles.grid} onLayout={(e) => setGridW(Math.floor(e.nativeEvent.layout.width))}>
        {(data ?? []).map((a) => (
          <View key={a.id} style={[styles.card, { width: cardW }, { backgroundColor: c.surface, borderColor: a.earned ? c.accent : c.border, opacity: a.earned ? 1 : 0.6 }]} accessibilityLabel={`${a.name}，${a.earned ? "已取得" : "尚未取得"}`}>
            <BadgeIcon icon={a.icon} size={44} dim={!a.earned} />
            <AppText variant="headline" style={{ textAlign: "center" }} numberOfLines={2}>
              {a.name}
            </AppText>
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }} numberOfLines={3}>
              {a.description || conditionText(a.type, a.threshold, a.courseTitle, a.feature, a.lessonTitle)}
            </AppText>
            {a.earned ? (
              <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>
                {a.earnedAt ? `${dateOnly(a.earnedAt)} 取得` : "已取得"}
              </AppText>
            ) : a.type === "course_completed" ? (
              <AppText variant="caption" tone="muted">
                尚未達成
              </AppText>
            ) : (
              <View style={{ alignSelf: "stretch", gap: 2 }}>
                <View style={[styles.track, { backgroundColor: c.border }]}>
                  <View style={{ height: 6, width: `${(a.current / a.threshold) * 100}%`, backgroundColor: c.accent, borderRadius: 3 }} />
                </View>
                <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
                  {a.current} / {a.threshold}
                </AppText>
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  card: { borderWidth: 2, borderRadius: radius.md, padding: space.md, alignItems: "center", gap: space.xs },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
});
