import { markFromSearch } from "@/lib/search-memory";
import { lessonHref } from "@/lib/lesson-href";
import { useThumb } from "@/lib/thumb";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { resolveUrl, type CourseSummary } from "@/api/client";
import { eventDays, sharerLine } from "@/features/format";
import { LessonMetaLine } from "./lesson-meta";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, NARROW, narrowDate, CardThumb, ThumbDuration, ThumbLock } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { lockReason } from "./lock-reason";
import type { SearchLesson } from "./course-search";
import { SpeakerMark } from "./speaker-mark";
import { SummaryMark } from "./summary-mark";

export type ChapterItem = { lesson: SearchLesson; course: CourseSummary; locked: boolean };

/**
 * 課程清單的「章節模式」：一堂一列，不分組、不顯示系列標題，順序每次打開都隨機。
 * 每列：課程封面縮圖、章節標題、分享者（獎銜、職稱）、日期與所屬課程、狀態（已完成／報名後觀看／敬請期待）。
 * 點一列：能看就直接進該章節播放，不能看（尚未報名、內容準備中）進課程介紹頁。
 */
export function ChapterList({ items }: { items: ChapterItem[] }) {
  const thumb = useThumb();
  const { c } = useTheme();
  const { member } = useSession();
  return (
    <View>
      {items.map(({ lesson, course, locked }) => {
        const who = sharerLine({ sharer: lesson.sharer, sharerRankName: lesson.sharerRankName, sharerTitle: lesson.sharerTitle, extraSharers: lesson.extraSharers });
        const date = lesson.eventDate ? eventDays(lesson.eventDate, null) : course.eventStart ? eventDays(course.eventStart, course.eventEnd) : "";
        const open = !locked && lesson.ready;
        return (
          <Pressable
            key={lesson.id}
            accessibilityRole="button"
            accessibilityLabel={`${lesson.title}${who ? `，${who}` : ""}`}
            onPress={() => (locked && flashText(lockReason(course, !!member)), markFromSearch(), router.push((open ? lessonHref(course.id, lesson.id) : `/course/${course.id}`) as never))}
            style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <View style={styles.thumb}>
              {lesson.coverUrl || course.coverUrl || course.edmUrl ? (
                <Image source={{ uri: thumb(resolveUrl((lesson.coverUrl || course.coverUrl || course.edmUrl) as string), 120) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
              ) : (
                <CardThumb kind="course" id={course.id} />
              )}
              {locked ? <ThumbLock size={26} /> : null}
              <ThumbDuration minutes={lesson.minutes} />
            </View>
            <View style={styles.mid}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {lesson.isSpeaker ? <SpeakerMark size={16} /> : null}
                {lesson.isSummary ? <SummaryMark size={16} /> : null}
                <AppText variant="callout" style={{ fontWeight: "800", flexShrink: 1 }} numberOfLines={2}>
                  {lesson.title}
                </AppText>
              </View>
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
              ) : locked ? (
                <View style={styles.lock}>
                  <Ionicons name="lock-closed-outline" size={13} color={c.textMuted} />
                  <AppText variant="caption" tone="muted">
                    {lockReason(course, !!member)}
                  </AppText>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 窄列的共用樣式（單元模式的章節列、系列頁的課程列共用，改一處兩邊一致）。 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm, borderWidth: 1, borderRadius: radius.md, padding: space.sm, marginBottom: space.sm },
  thumb: { width: 96, aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: "hidden", backgroundColor: "#fff", alignSelf: "flex-start" },
  mid: { flex: 1, minWidth: 0, gap: 2 },
  meta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  chip: { flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, marginTop: 2 },
  lock: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 },
});
