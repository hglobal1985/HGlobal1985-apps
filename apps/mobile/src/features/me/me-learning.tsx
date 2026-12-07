import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import type { CourseSummary } from "@/api/client";
import { LIST_CARD } from "@/features/courses/compact-row";
import { PersonCourseRow } from "@/features/people/people-rows";
import { loadLastLesson, type LastLesson } from "@/lib/last-lesson";
import { lessonHref } from "@/lib/lesson-href";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox } from "@/ui";

/**
 * 「我」頁的學習資料（原「學習中」分頁，杜杜龍 2026-12-07 併入「我」）：學習中＝已開通或播放超過 1% 的課程（清單卡不算）；
 * 等待審核另外提示；依最近一次學習排序。學習中、已完成兩格與「回到剛才的學習」都讀這一份。
 */
export function useMyLearning() {
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<CourseSummary[]>(member ? "/courses" : null);
  const [last, setLast] = useState<LastLesson | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (member) loadLastLesson(member.sub).then(setLast);
    }, [member?.sub]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const inLearning = (c: CourseSummary) => !c.isList && (c.enrollment === "opened" || c.started) && !c.hiddenFromLearning;
  const enrolled = useMemo(() => (data ?? []).filter((c) => inLearning(c) || c.enrollment === "pending"), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = data ?? [];
  const byRecent = (a: CourseSummary, b: CourseSummary) => (b.lastLearnedAt ?? "").localeCompare(a.lastLearnedAt ?? "");
  const mine = shown.filter(inLearning).sort(byRecent);
  const all = (data ?? []).filter(inLearning);
  return {
    data,
    error,
    loading,
    reload,
    enrolled,
    pending: shown.filter((c) => c.enrollment === "pending"),
    inProgress: mine.filter((c) => c.completedLessons < c.lessonCount),
    finished: mine.filter((c) => c.lessonCount > 0 && c.completedLessons >= c.lessonCount),
    /** 格子上的數量。 */
    counts: { learning: all.filter((c) => c.completedLessons < c.lessonCount).length, finished: all.filter((c) => c.lessonCount > 0 && c.completedLessons >= c.lessonCount).length },
    resume: last && all.some((c) => c.id === last.courseId) ? last : null,
  };
}
export type MyLearning = ReturnType<typeof useMyLearning>;

/** 回到剛才的學習（杜杜龍 2026-12-07：只在點「學習中」時顯示，放在宮格下方）。 */
export function ResumeCard({ l }: { l: MyLearning }) {
  if (!l.resume) return null;
  const r = l.resume;
  return (
    <Card>
      <AppText variant="caption" tone="muted">{r.courseTitle}</AppText>
      <AppText variant="callout" numberOfLines={2} style={{ fontWeight: "700" }}>{r.lessonTitle}</AppText>
      <Button label="回到剛才的學習" icon="play-circle-outline" onPress={() => router.push(lessonHref(r.courseId, r.lessonId) as never)} fullWidth />
    </Card>
  );
}

/** 課程清單（杜杜龍 2026-12-07：學習中、已完成跟「上台」同一種單純清單列，不要篩選、小樹苗、課程卡、隱藏）。 */
function CourseRows({ list }: { list: CourseSummary[] }) {
  return (
    <Card style={LIST_CARD}>
      {list.map((course) => (
        <PersonCourseRow key={course.id} course={{ id: course.id, title: course.title, coverUrl: course.coverUrl, minutes: course.totalMinutes }} />
      ))}
    </Card>
  );
}

/** 學習中格：學習中的課程清單；還在等待審核的課程另外提示一行。 */
export function LearningPanel({ l }: { l: MyLearning }) {
  if (l.error && !l.data) return <ErrorView message={l.error} onRetry={l.reload} />;
  if (l.loading && !l.data) return <LoadingView />;
  const any = l.enrolled.some((c) => !c.isList && c.enrollment !== "pending") || l.counts.learning + l.counts.finished > 0;
  return (
    <View style={{ gap: space.md }}>
      {l.pending.length ? <NoticeBox tone="warning" text={`${l.pending.length} 堂課程等待管理員確認，開通後會通知你。`} /> : null}
      {!any ? (
        <EmptyState icon="play-circle-outline" title="還沒有開通的課程" body="到課程頁挑一門免費課程，報名後立刻就能開始。" action={<Button label="去找課程" onPress={() => router.navigate("/courses")} />} />
      ) : l.inProgress.length ? (
        <CourseRows list={l.inProgress} />
      ) : (
        <EmptyState icon="library-outline" title="沒有學習中的課程" />
      )}
    </View>
  );
}

/** 已完成格。 */
export function FinishedPanel({ l }: { l: MyLearning }) {
  if (l.error && !l.data) return <ErrorView message={l.error} onRetry={l.reload} />;
  if (l.loading && !l.data) return <LoadingView />;
  return l.finished.length ? <CourseRows list={l.finished} /> : <EmptyState icon="checkmark-circle-outline" title="還沒有完成的課程" />;
}
