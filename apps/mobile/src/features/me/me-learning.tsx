import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { api, type CourseSummary } from "@/api/client";
import { SaplingBar } from "@/features/achievements/sapling-bar";
import { confirmSheet } from "@/features/confirm";
import { CourseCard } from "@/features/courses/course-card";
import { ElderCourseRow } from "@/features/elder/elder-search";
import { useModeProfile } from "@/lib/app-mode";
import { loadLastLesson, type LastLesson } from "@/lib/last-lesson";
import { lessonHref } from "@/lib/lesson-href";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, CardGrid, EmptyState, ErrorView, LoadingView, NoticeBox, Select } from "@/ui";
import { flashText } from "@/ui/flash-notice";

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
  const [kind, setKind] = useState("");
  const [seriesSel, setSeriesSel] = useState("");
  const inLearning = (c: CourseSummary) => !c.isList && (c.enrollment === "opened" || c.started) && !c.hiddenFromLearning;
  const enrolled = useMemo(() => (data ?? []).filter((c) => inLearning(c) || c.enrollment === "pending"), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const seriesList = useMemo(() => [...new Set(enrolled.map((c) => c.series).filter(Boolean))], [enrolled]);
  const shown = (data ?? []).filter((c) => (kind === "" || (kind === "free" ? c.free : !c.free)) && (seriesSel === "" || c.series === seriesSel));
  const byRecent = (a: CourseSummary, b: CourseSummary) => (b.lastLearnedAt ?? "").localeCompare(a.lastLearnedAt ?? "");
  const mine = shown.filter(inLearning).sort(byRecent);
  const all = (data ?? []).filter(inLearning);
  return {
    data,
    error,
    loading,
    reload,
    enrolled,
    seriesList,
    kind,
    setKind,
    seriesSel,
    setSeriesSel,
    pending: shown.filter((c) => c.enrollment === "pending"),
    inProgress: mine.filter((c) => c.completedLessons < c.lessonCount),
    finished: mine.filter((c) => c.lessonCount > 0 && c.completedLessons >= c.lessonCount),
    /** 格子上的數量（不受篩選影響）。 */
    counts: { learning: all.filter((c) => c.completedLessons < c.lessonCount).length, finished: all.filter((c) => c.lessonCount > 0 && c.completedLessons >= c.lessonCount).length },
    saplings: (data ?? []).reduce((n, x) => n + x.completedLessons, 0),
    resume: last && all.some((c) => c.id === last.courseId) ? last : null,
  };
}
export type MyLearning = ReturnType<typeof useMyLearning>;

/** 回到剛才的學習（放在宮格上方，一進「我」就看得到）。 */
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

function useHide(reload: () => void) {
  /** 免費課程、只是播放過的課程可以從「學習中」隱藏（付費課程沒有這顆 X）。 */
  const canHide = (c: CourseSummary) => (c.enrollment === "opened" && (c.watchFree || c.isPublic)) || (c.enrollment !== "opened" && c.started);
  const hide = async (course: CourseSummary) => {
    if (!(await confirmSheet({ title: "從學習中隱藏", message: "這門免費課程會從「學習中」消失，之後再打開課程頁就會回來。", confirmLabel: "隱藏", cancelLabel: "先不要" }))) return;
    try {
      await api("POST", `/courses/${course.id}/hide-learning`);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  return { canHide, hide };
}

function CourseList({ list, reload }: { list: CourseSummary[]; reload: () => void }) {
  const big = useModeProfile().bigLayout;
  const { canHide, hide } = useHide(reload);
  if (big) return <View>{list.map((course) => <ElderCourseRow key={course.id} course={course} />)}</View>;
  return (
    <CardGrid>
      {list.map((course) => (
        <CourseCard key={course.id} course={course} onHide={canHide(course) ? () => hide(course) : undefined} />
      ))}
    </CardGrid>
  );
}

function Filters({ l }: { l: MyLearning }) {
  const profile = useModeProfile();
  if (!l.enrolled.length) return null;
  return (
    <View style={{ flexDirection: profile.bigLayout ? "column" : "row", gap: space.sm }}>
      <Select label="費用" value={l.kind} options={[{ key: "", label: "全部（免費與付費）" }, { key: "free", label: "免費" }, { key: "paid", label: "付費" }]} onChange={l.setKind} />
      {profile.features.seriesFilter ? <Select label="系列" value={l.seriesSel} options={[{ key: "", label: "全部系列" }, ...l.seriesList.map((x) => ({ key: x, label: x }))]} onChange={l.setSeriesSel} /> : null}
    </View>
  );
}

/** 學習中格：小樹苗、篩選、等待審核提示、學習中的課程卡。 */
export function LearningPanel({ l }: { l: MyLearning }) {
  if (l.error && !l.data) return <ErrorView message={l.error} onRetry={l.reload} />;
  if (l.loading && !l.data) return <LoadingView />;
  const any = l.enrolled.some((c) => !c.isList && c.enrollment !== "pending") || l.counts.learning + l.counts.finished > 0;
  return (
    <View style={{ gap: space.md }}>
      <SaplingBar saplings={l.saplings} />
      <Filters l={l} />
      {l.pending.length ? <NoticeBox tone="warning" text={`${l.pending.length} 堂課程等待管理員確認，開通後會通知你。`} /> : null}
      {!any ? (
        <EmptyState icon="play-circle-outline" title="還沒有開通的課程" body="到課程頁挑一門免費課程，報名後立刻就能開始。" action={<Button label="去找課程" onPress={() => router.navigate("/courses")} />} />
      ) : l.inProgress.length ? (
        <CourseList list={l.inProgress} reload={l.reload} />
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
  return (
    <View style={{ gap: space.md }}>
      <Filters l={l} />
      {l.finished.length ? <CourseList list={l.finished} reload={l.reload} /> : <EmptyState icon="checkmark-circle-outline" title="還沒有完成的課程" />}
    </View>
  );
}
