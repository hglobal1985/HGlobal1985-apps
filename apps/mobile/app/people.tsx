import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { shareLink } from "@/lib/share";
import { showUrlAlias } from "@/lib/url-alias";
import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { successHref } from "@/features/courses/share-mark";
import { MemberHeader } from "@/features/member-header";
import { PageHeader } from "@/features/page-header";
import { conditionText } from "@/features/achievements/text";
import { dateOnly } from "@/features/format";
import { useLayout } from "@/theme/layout";
import { BadgeIcon } from "@/features/achievements/badge-icon";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { BottomSheet } from "@/ui/bottom-sheet";
import { AppText, Card, EmptyState, ErrorView, GuestGate, LoadingView, Screen, SegmentTabs } from "@/ui";

type Course = { id: string; title: string; total: number; done: number };
type Choices = { choices: { sub: string; name: string; avatar: string | null }[] };
type Ach = { id: string; name: string; icon: string; description: string; type: string; threshold: number; feature: string | null; courseTitle: string | null; lessonTitle: string | null; earnedAt: string };
type Person = {
  title?: string;
  rank?: { rankLabel: string; rankBadge: string | null; rankBadgeArt: { width: number; height: number; top: number; bottom: number } | null } | null;
  lists?: { title: string; number: string; slug: string; count: number }[];
  bookcase?: string | null;
  code?: string | null;
  name: string;
  sub: string | null;
  avatar: string | null;
  self: boolean;
  sharer: { lessons: { block: string | null; id: string; courseId: string; courseTitle: string; title: string; eventDate: string | null }[]; courses: number } | null;
  learner: { learning: Course[]; completed: Course[]; achievements: Ach[]; comments: { id: string; courseId: string; courseTitle: string; body: string; at: string }[] } | null;
};

/**
 * 會員個人頁（杜杜龍 2026-12-06）：從課程清單點分享者姓名旁的「認識他」進入。
 * 分類只有「分享者」「學員」兩個；沒有分享者紀錄就只剩學員內容、兩個標籤都不顯示。
 */
export default function PeopleScreen({ code }: { code?: string } = {}) {
  const { c } = useTheme();
  const { member } = useSession();
  const p = useLocalSearchParams<{ sub?: string; name?: string; code?: string }>();
  const q = code || p.code ? `code=${encodeURIComponent(code ?? p.code ?? "")}` : p.sub ? `sub=${encodeURIComponent(p.sub)}` : `name=${encodeURIComponent(p.name ?? "")}`;
  const { data, error, loading, reload } = useApi<Person & Choices>(member ? `/people?${q}` : null);
  const lay = useLayout();
  const [ach, setAch] = useState<Ach | null>(null);
  const [tab, setTab] = useState<"sharer" | "learner" | "lists" | "badges">("sharer");
  // 網址列改成這個人的網址（會員編號或 speaker 臨時網址），不留 /people?name=…（杜杜龍 2026-12-06 回報網址不正確）。
  const aliasCode = data && !("choices" in data && data.choices) ? data.code : null;
  useEffect(() => {
    if (aliasCode) showUrlAlias(`/${aliasCode}`);
  }, [aliasCode]);
  if (!member) return <Screen><GuestGate icon="people-outline" body="登入後可以認識這位分享者與學員。" /></Screen>;
  if (error && !data) return <Screen><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data || loading) return <Screen><LoadingView /></Screen>;
  // 夫妻共用同一個編號：兩位都列出來讓使用者選。
  if (data.choices)
    return (
      <Screen>
        <AppText variant="title">這個編號有兩位會員</AppText>
        <Card style={{ gap: 0 }}>
          {data.choices.map((m) => (
            <Pressable key={m.sub} accessibilityRole="button" onPress={() => router.replace(`/people?sub=${encodeURIComponent(m.sub)}`)} style={[styles.row, { borderColor: c.border }]}>
              <AppText style={{ flex: 1 }}>{m.name}</AppText>
            </Pressable>
          ))}
        </Card>
      </Screen>
    );
  const hasSharer = !!data.sharer;
  const hasLearner = !!data.learner;
  const hasLists = true; // 播放清單標籤一律顯示（杜杜龍 2026-12-06），沒有就顯示「還沒有播放清單」
  const hasBadges = !!data.learner?.achievements.length;
  // 標籤：分享者、學員、播放清單；只有一類內容時，標籤列整個隱藏。
  const tabs = [hasSharer && { key: "sharer" as const, label: "分享者" }, hasLearner && { key: "learner" as const, label: "學員" }, { key: "lists" as const, label: "播放清單" }, hasBadges && { key: "badges" as const, label: "成就" }].filter(Boolean) as { key: "sharer" | "learner" | "lists" | "badges"; label: string }[];
  const cur = tabs.find((t) => t.key === tab)?.key ?? tabs[0]?.key;
  const open = (id: string) => router.push(`/course/${id}`);
  const courseRow = (x: Course) => (
    <Pressable key={x.id} accessibilityRole="button" onPress={() => open(x.id)} style={[styles.row, { borderColor: c.border }]}>
      <AppText style={{ flex: 1 }} numberOfLines={2}>{x.title}</AppText>
      <AppText variant="caption" tone="muted">{x.total ? `${x.done}/${x.total}` : ""}</AppText>
    </Pressable>
  );
  const pagePath = data.code ? `/${data.code}` : `/people?name=${encodeURIComponent(data.name)}`;
  return (
    <>
    <PageHeader title={data.name || "會員"} path={pagePath} shareTitle={data.name || "會員"} backTo="/courses" />
    <Screen wide header={false}>
      <MemberHeader member={{ sub: data.sub ?? "", name: data.name || "會員", role: "student", demo: false, rank: null, titles: [], reviewer: false, center: null, avatarUrl: data.avatar, rankLabel: data.rank?.rankLabel ?? null, rankBadge: data.rank?.rankBadge ?? null, rankBadgeArt: data.rank?.rankBadgeArt ?? null } as never} scale={lay.large ? 1.15 : 1} />
      <View style={{ alignItems: "center", gap: 2 }}>
        {data.title ? <AppText variant="callout" tone="muted">{data.title}</AppText> : null}
        {hasSharer ? <AppText variant="callout" tone="muted">{`${data.sharer!.lessons.length} 堂教材·${data.sharer!.courses} 門課`}</AppText> : null}
        {data.code ? <AppText variant="caption" tone="muted">{`learn.hglobal1985.com/${data.code}`}</AppText> : null}
      </View>
      {data.bookcase ? <Pressable accessibilityRole="button" onPress={() => router.push(`/${data.bookcase}/bookcase` as never)} style={[styles.row, { borderColor: c.accent, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md }]}><AppText style={{ flex: 1, fontWeight: "800" }}>📚 他的書櫃</AppText></Pressable> : null}
      {tabs.length > 1 ? <SegmentTabs value={cur!} onChange={setTab} options={tabs} /> : null}
      {cur === "lists" && !data.lists?.length ? <AppText tone="muted" style={{ textAlign: "center" }}>還沒有播放清單</AppText> : null}
      {cur === "lists" && data.lists?.length ? (
        <Card style={{ gap: 0 }}>
          {data.lists.map((l) => (
            <Pressable key={`${l.number}/${l.slug}`} accessibilityRole="button" onPress={() => router.push(`/${l.number}/${l.slug}` as never)} style={[styles.row, { borderColor: c.border }]}>
              <AppText style={{ flex: 1 }} numberOfLines={2}>{l.title}</AppText>
              <AppText variant="caption" tone="muted">{`${l.count} 項`}</AppText>
            </Pressable>
          ))}
        </Card>
      ) : null}
      {cur === "sharer" && data.sharer ? (
        <Card style={{ gap: 0 }}>
          {data.sharer.lessons.map((l) => (
            <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push(successHref({ id: l.courseId, shareBlock: l.block, shareLesson: l.id }) as never)} style={[styles.row, { borderColor: c.border, flexDirection: "column", alignItems: "flex-start", gap: 2 }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <View style={[styles.play, { backgroundColor: c.accent }]}><Ionicons name="play" size={16} color={c.textOnAccent} /></View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontWeight: "800" }}>{l.title}</AppText>
                  <AppText variant="caption" tone="muted">{`${l.courseTitle}${l.eventDate ? `·${l.eventDate}` : ""}`}</AppText>
                </View>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : null}
      {cur === "learner" && data.learner ? (
        <View style={{ gap: space.md }}>
          <AppText variant="headline">{`學習中（${data.learner.learning.length}）`}</AppText>
          {data.learner.learning.length ? <Card style={{ gap: 0 }}>{data.learner.learning.map(courseRow)}</Card> : <AppText tone="muted">目前沒有學習中的課程</AppText>}
          <AppText variant="headline">{`已完成（${data.learner.completed.length}）`}</AppText>
          {data.learner.completed.length ? <Card style={{ gap: 0 }}>{data.learner.completed.map(courseRow)}</Card> : <AppText tone="muted">還沒有完成的課程</AppText>}
          <AppText variant="headline">{`留言（${data.learner.comments.length}）`}</AppText>
          {data.learner.comments.length ? (
            <Card style={{ gap: 0 }}>
              {data.learner.comments.map((m) => (
                <Pressable key={m.id} accessibilityRole="button" onPress={() => open(m.courseId)} style={[styles.row, { borderColor: c.border, flexDirection: "column", alignItems: "flex-start", gap: 2 }]}>
                  <AppText>{m.body}</AppText>
                  <AppText variant="caption" tone="muted">{`${m.courseTitle}·${m.at.slice(0, 10)}`}</AppText>
                </Pressable>
              ))}
            </Card>
          ) : <AppText tone="muted">還沒有留言</AppText>}
        </View>
      ) : null}
      {cur === "badges" && data.learner ? (
        <View style={{ gap: space.md }}>
          {data.learner.achievements.length ? (
            <View style={styles.badges}>
              {data.learner.achievements.map((a) => (
                <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`${a.name}，查看完成條件`} onPress={() => setAch(a)} style={styles.badge}>
                  <BadgeIcon icon={a.icon} size={44} />
                  <AppText variant="caption" numberOfLines={2} style={{ textAlign: "center" }}>{a.name}</AppText>
                </Pressable>
              ))}
            </View>
          ) : <AppText tone="muted">還沒有成就</AppText>}
        </View>
      ) : null}
      {!tabs.length ? <EmptyState icon="person-outline" title="沒有更多資料" body="這位目前沒有可以顯示的內容。" /> : null}
    </Screen>
    {ach ? (
      <BottomSheet onClose={() => setAch(null)}>
        <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.md }}>
          <BadgeIcon icon={ach.icon} size={72} />
          <AppText variant="headline" style={{ textAlign: "center" }}>{ach.name}</AppText>
          <AppText tone="muted" style={{ textAlign: "center" }}>{ach.description || conditionText(ach.type as never, ach.threshold, ach.courseTitle, ach.feature ?? undefined, ach.lessonTitle)}</AppText>
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{ach.earnedAt ? `${dateOnly(ach.earnedAt)} 取得` : "已取得"}</AppText>
        </View>
      </BottomSheet>
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  hero: { alignItems: "center", gap: 4, paddingVertical: space.md },
  avatarBig: { width: 96, height: 96, borderRadius: 48 },
  shareBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 20, minHeight: 44, marginTop: space.sm },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  badge: { width: 76, alignItems: "center", gap: 4, borderRadius: radius.md },
});
