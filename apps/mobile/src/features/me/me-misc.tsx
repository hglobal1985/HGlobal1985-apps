import { View } from "react-native";
import type { CourseSummary } from "@/api/client";
import { LIST_CARD } from "@/features/courses/compact-row";
import { PersonLessonRow, type PersonLesson } from "@/features/people/people-rows";
import type { SuccessCourse } from "@/features/courses/share-mark";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { Card, EmptyState, ErrorView, LoadingView } from "@/ui";

/** 自己的個人頁資料（/people?sub=自己）：「我」頁的上台格讀這一份。 */
export type MyPeople = {
  sharer: { lessons: PersonLesson[]; courses: number } | null;
  learner: { comments: { id: string; courseId: string; courseTitle: string; body: string; at: string }[] } | null;
};

/**
 * 上台格（杜杜龍 2026-12-10：和課程頁「我的上台」兩邊要同步；同日再改「不要縮排、不顯示上一層的課程名稱，直接平鋪全展開」）：
 * 一張卡平鋪列出自己上台的每一堂（個人頁同一套列：縮圖＋長度、加入清單、分享；點了跳到那一堂並金色高光），
 * 順序照「我的上台」的課程順序（同一份 `/my/success-path`），同一門課的幾堂排在一起。
 */
export function StagePanel({ p }: { p: { data?: MyPeople; error: string | null; loading: boolean; reload: () => void } }) {
  // 人物照已併入上方大頭照（點大頭照管理，共用模組 AvatarManageSheet；杜杜龍 2026-12-12），這一格不再有人物照區塊。
  const path = useApi<{ courses: (CourseSummary & SuccessCourse)[] }>("/my/success-path");
  if (p.error && !p.data) return <ErrorView message={p.error} onRetry={p.reload} />;
  if (path.error && !path.data) return <ErrorView message={path.error} onRetry={path.reload} />;
  if ((p.loading && !p.data) || (path.loading && !path.data)) return <LoadingView />;
  const list = p.data?.sharer?.lessons ?? [];
  const rows = stageGroups(path.data?.courses ?? [], list).flatMap((g) => g.lessons);
  if (!rows.length) return <View style={{ gap: space.md }}><EmptyState icon="mic-outline" title="還沒有上台紀錄" body="管理員把你綁定為上台者後，你上台的教材會出現在這裡。" /></View>;
  return (
    <View style={{ gap: space.md }}>
      <Card style={LIST_CARD}>{rows.map((l) => <PersonLessonRow key={l.id} l={l} />)}</Card>
    </View>
  );
}

/** 上台排序：照「我的上台」的課程順序，同一門課的幾堂排在一起；萬一有教材的課不在「我的上台」裡，也接在後面列出，不會漏。 */
function stageGroups(courses: SuccessCourse[], lessons: PersonLesson[]) {
  const out = courses.map((course) => ({ id: course.id, lessons: lessons.filter((l) => l.courseId === course.id) }));
  const known = new Set(courses.map((x) => x.id));
  for (const l of lessons) {
    if (known.has(l.courseId)) continue;
    known.add(l.courseId);
    out.push({ id: l.courseId, lessons: lessons.filter((x) => x.courseId === l.courseId) });
  }
  return out;
}
