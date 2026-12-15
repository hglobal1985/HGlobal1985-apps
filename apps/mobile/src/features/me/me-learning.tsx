import { router, useFocusEffect } from "expo-router";
import { byRecentOpen, inLearning, stillLearning } from "@/lib/course-opens";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import type { CourseSummary } from "@/api/client";
import { ChapterList, type ChapterItem } from "@/features/courses/chapter-list";
import { LIST_CARD } from "@/features/courses/compact-row";
import type { SearchLesson } from "@/features/courses/course-search";
import { canWatchCourse } from "@/features/courses/lock-reason";
import { PersonCourseRow, PersonLessonRow, type PersonLesson } from "@/features/people/people-rows";
import { MetaLine } from "@/features/courses/compact-row";
import { eventDays } from "@/features/format";
import { loadLastLesson, type LastLesson } from "@/lib/last-lesson";
import { lessonHref } from "@/lib/lesson-href";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox } from "@/ui";

/**
 * 「我」頁的學習資料（原「學習中」分頁，杜杜龍 2026-12-07 併入「我」）：學習中＝已開通或播放超過 1% 的課程（清單卡不算）；
 * 等待審核另外提示；依最近一次學習排序。學習中、已完成兩格與「回到剛才的學習」都讀這一份。
 * 已完成（杜杜龍 2026-12-08「明明一大堆綠勾勾卻是 0」）＝看完的「每一堂」（和列表縮圖左下角綠勾勾同一份資料，`/search-index` 的 `completed`），
 * 格子數字是「N 堂」；整門課每一堂都看完的另外列在最上面。
 */
export function useMyLearning() {
  const { member } = useSession();
  const { data, error, loading, reload } = useApi<CourseSummary[]>(member ? "/courses" : null);
  const idx = useApi<{ lessons: SearchLesson[] }>(member ? "/search-index" : null);
  const [last, setLast] = useState<LastLesson | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (member) loadLastLesson(member.sub).then(setLast);
    }, [member?.sub]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  const enrolled = useMemo(() => (data ?? []).filter((c) => inLearning(c) || c.enrollment === "pending"), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = data ?? [];
  // 最近一次開啟的排最前面（打開課程頁也算，杜杜龍 2026-12-10）。
  const mine = shown.filter(inLearning).sort(byRecentOpen);
  const all = (data ?? []).filter(inLearning);
  const isAdmin = member?.role === "admin";
  // 看完的每一堂：最新看完的排最上面（和列表綠勾勾同一份資料）。
  const doneLessons = useMemo<ChapterItem[]>(() => {
    const byId = new Map((data ?? []).map((c) => [c.id, c]));
    const out: ChapterItem[] = [];
    for (const l of idx.data?.lessons ?? []) {
      const co = l.completed ? byId.get(l.courseId) : undefined;
      if (co && canWatchCourse(co, isAdmin)) out.push({ lesson: l, course: co, locked: false }); // 沒解鎖的不算看完（杜杜龍 2026-12-08）
    }
    return out.sort((a, b) => (b.lesson.completedAt ?? "").localeCompare(a.lesson.completedAt ?? ""));
  }, [data, idx.data, isAdmin]);
  return {
    data,
    error,
    loading,
    reload,
    enrolled,
    pending: shown.filter((c) => c.enrollment === "pending"),
    inProgress: mine.filter(stillLearning),
    finished: mine.filter((c) => !stillLearning(c) && c.lessonCount > 0),
    doneLessons,
    /** 看完的單元讀取狀態（已完成格用）。 */
    idx: { ready: !!idx.data, error: idx.error, loading: idx.loading, reload: idx.reload },
    /** 格子上的數量（已完成＝看完幾堂）。 */
    counts: { learning: all.filter(stillLearning).length, doneLessons: doneLessons.length },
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
        <PersonCourseRow key={course.id} tile={course} course={{ id: course.id, title: course.title, coverUrl: course.coverUrl, minutes: course.totalMinutes }} />
      ))}
    </Card>
  );
}

type HistoryLesson = PersonLesson & { percent: number; watchedAt: string };
const two = (n: number) => String(n).padStart(2, "0");

/**
 * 學習中格（杜杜龍 2026-12-15 改版）：下方是「播放紀錄」——一列一堂教材（不是整張課程卡），最近播放的在最上面。
 * 和個人頁「上台」同一個教材列模組（PersonLessonRow：系列 › 課程麵包屑、縮圖、加入最愛、分享），
 * 小字換成最近一次播放的日期時間與看到幾 %；點了進課程頁、捲到那一列並高光。還在等待審核的課程另外提示一行。
 */
export function LearningPanel({ l }: { l: MyLearning }) {
  const { member } = useSession();
  const hist = useApi<HistoryLesson[]>(member ? "/my/history" : null);
  if (l.error && !l.data) return <ErrorView message={l.error} onRetry={l.reload} />;
  if (hist.error && !hist.data) return <ErrorView message={hist.error} onRetry={hist.reload} />;
  if ((l.loading && !l.data) || (hist.loading && !hist.data)) return <LoadingView />;
  const rows = hist.data ?? [];
  return (
    <View style={{ gap: space.md }}>
      {l.pending.length ? <NoticeBox tone="warning" text={`${l.pending.length} 堂課程等待管理員確認，開通後會通知你。`} /> : null}
      {rows.length ? (
        <Card style={LIST_CARD}>
          {rows.map((h) => {
            const d = new Date(h.watchedAt);
            const ok = !Number.isNaN(d.getTime());
            return (
              <PersonLessonRow
                key={h.id}
                l={h}
                meta={<MetaLine date={ok ? eventDays(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, null) : undefined} text={`${ok ? `${two(d.getHours())}:${two(d.getMinutes())} 播放・` : ""}進度 ${h.percent}%`} />}
              />
            );
          })}
        </Card>
      ) : (
        <EmptyState icon="play-circle-outline" title="還沒有播放紀錄" body="到課程頁挑一堂教材開始看，播放過的教材會依時間列在這裡。" action={<Button label="去找課程" onPress={() => router.navigate("/courses")} />} />
      )}
    </View>
  );
}

/** 已完成格：整門看完的課程（有才顯示）＋看完的每一堂（最新看完的在最上面，縮圖左下角綠勾勾，和列表同一種列）。 */
export function FinishedPanel({ l }: { l: MyLearning }) {
  if (l.error && !l.data) return <ErrorView message={l.error} onRetry={l.reload} />;
  if (l.idx.error && !l.idx.ready) return <ErrorView message={l.idx.error} onRetry={l.idx.reload} />;
  if ((l.loading && !l.data) || (l.idx.loading && !l.idx.ready)) return <LoadingView />;
  if (!l.finished.length && !l.doneLessons.length) return <EmptyState icon="checkmark-circle-outline" title="還沒有看完的單元" body="每看完一堂，縮圖左下角會出現綠色勾勾，也會列在這裡。" />;
  return (
    <View style={{ gap: space.md }}>
      {l.finished.length ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="callout" style={{ fontWeight: "800" }}>{`整門看完的課程（${l.finished.length} 門）`}</AppText>
          <CourseRows list={l.finished} />
        </View>
      ) : null}
      {l.doneLessons.length ? (
        <View style={{ gap: space.xs }}>
          <AppText variant="callout" style={{ fontWeight: "800" }}>{`看完的單元（${l.doneLessons.length} 堂）`}</AppText>
          <ChapterList items={l.doneLessons} />
        </View>
      ) : null}
    </View>
  );
}
