import { successHref } from "@/features/courses/share-mark";
import { markFromSearch } from "@/lib/search-memory";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import type { CourseSummary } from "@/api/client";
import { eventDays, sharerLine } from "@/features/format";
import { LessonMetaLine } from "./lesson-meta";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { RowThumb } from "@/ui/row-thumb";
import { AppText, NARROW, narrowDate } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { lockReason, unlockLabel } from "./lock-reason";
import type { SearchLesson } from "./course-search";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { ListPager, usePaged } from "./list-pager";

export type ChapterItem = { lesson: SearchLesson; course: CourseSummary; locked: boolean };

/**
 * 課程清單的「章節模式」：一堂一列，不分組、不顯示系列標題，順序每次打開都隨機。
 * 每列：課程封面縮圖、章節標題、分享者（獎銜、職稱）、日期與所屬課程、狀態（已完成／報名後觀看／敬請期待）。
 * 點一列：能看就直接進該章節播放，不能看（尚未報名、內容準備中）進課程介紹頁。
 * 一頁只顯示 20 個（杜杜龍 2026-12-07），超過要手動按「下一頁」；換頁後捲回清單最上面。篩選、搜尋、分類改變時回到第 1 頁。
 */
export function ChapterList({ items }: { items: ChapterItem[] }) {
  const { c } = useTheme();
  const { member } = useSession();
  const pg = usePaged(items, "chapter-list-top", (x) => x.lesson.id);
  return (
    <View>
      <View nativeID="chapter-list-top" />
      {pg.shown.length ? <View style={[styles.box, { backgroundColor: c.surface, borderColor: c.border }]}>
      {pg.shown.map(({ lesson, course, locked }, i) => {
        const who = sharerLine({ sharer: lesson.sharer, sharerRankName: lesson.sharerRankName, sharerTitle: lesson.sharerTitle, extraSharers: lesson.extraSharers });
        const date = lesson.eventDate ? eventDays(lesson.eventDate, null) : course.eventStart ? eventDays(course.eventStart, course.eventEnd) : "";
        return (
          <Pressable
            key={lesson.id}
            accessibilityRole="button"
            accessibilityLabel={`${lesson.title}${who ? `，${who}` : ""}`}
            onPress={() => (locked && flashText(lockReason(course, !!member)), markFromSearch(), router.push(successHref({ id: course.id, shareBlock: lesson.blockId, shareLesson: lesson.id })))}
            style={[styles.row, { borderColor: c.border }, i === pg.shown.length - 1 && styles.last]}
          >
            <RowThumb url={lesson.coverUrl || course.coverUrl || course.edmUrl} courseId={course.id} locked={locked} lockLabel={unlockLabel(course)} minutes={lesson.minutes} fileBytes={lesson.fileBytes} marks={lessonMarks(lesson, course)} style={{ alignSelf: "flex-start" }} />
            <View style={styles.mid}>
              {/* 安麗／主題／總結／短片／檔案／音檔圖示不放標題前面，改在縮圖右上角（白色小圖示，杜杜龍 2026-12-08） */}
              <AppText variant="callout" style={{ fontWeight: "800" }} numberOfLines={2}>
                {lesson.title}
              </AppText>
              <LessonMetaLine lesson={lesson} showDate={lesson.showLessonDates} />
              <View style={styles.meta}>
                <AppText variant="caption" tone="muted" numberOfLines={1} style={[{ flexShrink: 1 }, NARROW]}>
                  {lesson.showLessonDates ? narrowDate(date) : ""}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1} style={{ maxWidth: "45%" }}>
                  {course.title}
                </AppText>
              </View>
              {lesson.completed ? (
                <View style={[styles.chip, { backgroundColor: c.accentSoft }]}>
                  <Ionicons name="checkmark-circle" size={14} color={c.accentText} />
                  <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>
                    已完成
                  </AppText>
                </View>
              ) : !lesson.ready ? (
                <AppText variant="caption" tone="muted">
                  敬請期待
                </AppText>
              ) : null /* 鎖住的原因改寫在縮圖鎖頭下方（免費解鎖／付費解鎖，杜杜龍 2026-12-08） */}
            </View>
          </Pressable>
        );
      })}
      </View> : null}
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
