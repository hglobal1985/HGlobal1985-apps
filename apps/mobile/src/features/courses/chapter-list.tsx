import { successHref } from "@/features/courses/share-mark";
import { markFromSearch } from "@/lib/search-memory";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { CourseSummary } from "@/api/client";
import { LessonMetaLine } from "./lesson-meta";
import { radius, space } from "@/theme/tokens";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { lockReason, unlockLabel } from "./lock-reason";
import type { SearchLesson } from "./course-search";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { ListPager, usePaged } from "./list-pager";
import { LIST_CARD } from "./compact-row";
import { Card } from "@/ui";
import { PersonLessonRow } from "@/features/people/people-rows";

export type ChapterItem = { lesson: SearchLesson; course: CourseSummary; locked: boolean };

/**
 * 課程清單的「章節模式」：一堂一列，不分組、不顯示系列標題，順序每次打開都隨機。
 * 每列：課程封面縮圖（已完成＝左下角綠勾勾）、章節標題、分享者（獎銜、職稱）、日期與所屬課程、狀態（敬請期待）。
 * 點一列：能看就直接進該章節播放，不能看（尚未報名、內容準備中）進課程介紹頁。
 * 一頁只顯示 20 個（杜杜龍 2026-12-07），超過要手動按「下一頁」；換頁後捲回清單最上面。篩選、搜尋、分類改變時回到第 1 頁。
 */
export function ChapterList({ items }: { items: ChapterItem[] }) {
  const { member } = useSession();
  const pg = usePaged(items, "chapter-list-top", (x) => x.lesson.id);
  return (
    <View>
      <View nativeID="chapter-list-top" />
      {/* 每一列＝全站教材列模組 PersonLessonRow（杜杜龍 2026-12-15：和「我」頁上台同一個）：第一行「系列 › 課程」、縮圖、標題、上台者、加入最愛＋分享。 */}
      {pg.shown.length ? (
        <Card style={[LIST_CARD, { marginBottom: space.sm }]}>
          {pg.shown.map(({ lesson, course, locked }) => (
            <PersonLessonRow
              key={lesson.id}
              l={{ id: lesson.id, courseId: course.id, courseTitle: course.title, series: course.series, block: lesson.blockId ?? null, title: lesson.title, eventDate: lesson.eventDate, minutes: lesson.minutes, coverUrl: lesson.coverUrl || course.coverUrl || course.edmUrl, hostUnit: course.hostUnit }}
              thumb={{ locked, lockLabel: unlockLabel(course), fileBytes: lesson.fileBytes, completed: lesson.completed && !locked /* 沒解鎖就不算看完（杜杜龍 2026-12-08） */, marks: lessonMarks(lesson, course) }}
              meta={<LessonMetaLine lesson={lesson} showDate={lesson.showLessonDates} text={!lesson.ready && !(lesson.completed && !locked) ? "敬請期待" : undefined} />}
              onPress={() => (locked && flashText(lockReason(course, !!member)), markFromSearch(), router.push(successHref({ id: course.id, shareBlock: lesson.blockId, shareLesson: lesson.id })))}
            />
          ))}
        </Card>
      ) : null}
      <ListPager {...pg} />
    </View>
  );
}

/** 窄列的共用樣式（列表的單元列、人物列共用，改一處兩邊一致）：外框 `box` 包住所有列，列與列相黏、細線分隔。 */
export const styles = StyleSheet.create({
  // 每一列相黏（杜杜龍 2026-12-08）：整份清單一個外框（box），列與列之間只用細線分隔，不再一張張分開的卡片。
  box: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden", marginBottom: space.sm },
  row: { flexDirection: "row", gap: space.sm, padding: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  last: { borderBottomWidth: 0 },
  thumb: { width: 96, aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: "hidden", backgroundColor: "#fff", alignSelf: "flex-start" },
  mid: { flex: 1, minWidth: 0, gap: 2 },
  meta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  chip: { flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, marginTop: 2 },
  lock: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 },
});
