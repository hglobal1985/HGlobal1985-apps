import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { PersonCard } from "@/api/client";
import { centerTitle } from "@/features/format";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useApi, useSession } from "@/state/session";
import { tileColumns } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, GuestGate, LoadingView } from "@/ui";

/**
 * 課程頁「人物」（杜杜龍 2026-12-07）：所有分享者的名片——人物封面照、姓名、獎銜、職稱、中心、教材數量；教材多的排前面。
 * 點名片前往「認識他」個人頁（/people?name=，已綁定會員會自動顯示會員資料）。手機兩欄，平板、電腦依寬度增加欄數。需登入。
 * 搜尋照全站規則：按搜尋一律切到「單元」搜尋，關掉搜尋再回到「人物」。
 */
export function PeopleGrid() {
  const { member } = useSession();
  const { c } = useTheme();
  const list = useApi<{ people: PersonCard[] }>(member ? "/people/list" : null);
  const [w, setW] = useState(0);
  if (!member) return <GuestGate icon="people-outline" body="登入後可以認識所有分享者。" />;
  if (list.error && !list.data) return <ErrorView message={list.error} onRetry={list.reload} />;
  if (!list.data) return <LoadingView />;
  const people = list.data.people;
  if (!people.length) return <EmptyState icon="people-outline" title="還沒有分享者" />;
  const cols = tileColumns(w || 390);
  const tileW = w ? Math.floor((w - space.sm * (cols - 1)) / cols) : 0;
  return (
    <View style={styles.grid} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      {tileW
        ? people.map((p) => (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}，${[p.rankName, p.title, p.center ? centerTitle(p.center) : ""].filter(Boolean).join("、")}，教材 ${p.lessons} 堂，點一下認識他`}
              onPress={() => router.push(`/people?name=${encodeURIComponent(p.name)}`)}
              style={({ pressed }) => [styles.card, { width: tileW, borderColor: c.border, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
            >
              <PersonAvatar url={p.photoUrl} size={76} name={p.name} />
              <AppText variant="headline" numberOfLines={1} style={styles.center}>
                {p.name}
              </AppText>
              {p.rankName ? (
                <AppText variant="caption" numberOfLines={1} style={[styles.center, { color: c.accentText, fontWeight: "700" }]}>
                  {p.rankName}
                </AppText>
              ) : null}
              {p.title ? (
                <AppText variant="caption" numberOfLines={2} style={styles.center}>
                  {p.title}
                </AppText>
              ) : null}
              {p.center ? (
                <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.center}>
                  {centerTitle(p.center)}
                </AppText>
              ) : null}
              <View style={[styles.count, { backgroundColor: c.accentSoft }]}>
                <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{`教材 ${p.lessons} 堂・${p.courses} 門課`}</AppText>
              </View>
            </Pressable>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  card: { alignItems: "center", gap: 4, padding: space.sm, paddingTop: space.md, borderWidth: 1, borderRadius: radius.lg, minHeight: 200 },
  center: { textAlign: "center", alignSelf: "stretch" },
  count: { marginTop: "auto", paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
});
