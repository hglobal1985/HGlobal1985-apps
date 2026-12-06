import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { CompactRow, MetaLine, RowButtons } from "@/features/courses/compact-row";
import { successHref } from "@/features/courses/share-mark";
import { eventDays } from "@/features/format";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { ListCover } from "@/features/my-lists/list-cover";
import { lessonHref } from "@/lib/lesson-href";
import { shareLink } from "@/lib/share";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { CardThumb } from "@/ui";
import { RowShare } from "@/features/courses/material-rows";

/**
 * 會員個人頁的列表模組（杜杜龍 2026-12-06）：分享者教材、學習中／已完成課程、播放清單三種列，
 * 一律走「教材列」同一套長相（CompactRow）：右側「加入我的清單」＋「分享」鈕；教材左邊是播放圖示、
 * 課程是課程封面、播放清單是用戶自訂封面（沒有就預設圖）。要改個人頁列表的樣子只改這個檔案。
 */
const ORIGIN = "https://learn.hglobal1985.com";

export type PersonLesson = { block: string | null; id: string; courseId: string; courseTitle: string; title: string; eventDate: string | null };
export function PersonLessonRow({ l }: { l: PersonLesson }) {
  const { c } = useTheme();
  return (
    <CompactRow
      leading={<View style={{ width: 42, alignItems: "center" }}><Ionicons name="play-circle-outline" size={28} color={c.accent} /></View>}
      title={l.title}
      titleLines={2}
      meta={<MetaLine date={l.eventDate ? eventDays(l.eventDate, null) : undefined} text={l.courseTitle} />}
      actions={
        <RowButtons>
          <RowAddToList target={{ kind: "lesson", ref: l.id, ref2: l.courseId }} title={l.title} />
          <RowShare label={`分享：${l.title}`} onShare={() => shareLink(l.title, `${ORIGIN}${lessonHref(l.courseId, l.id)}`)} />
        </RowButtons>
      }
      onPress={() => router.push(successHref({ id: l.courseId, shareBlock: l.block, shareLesson: l.id }) as never)} // 和「我的回憶」同一組：展開區塊、捲到那一列、金色高光
    />
  );
}

export function PersonCourseRow({ course }: { course: { id: string; title: string } }) {
  return (
    <CompactRow
      leading={<View style={{ width: 96, aspectRatio: 16 / 9, borderRadius: 8, overflow: "hidden" }}><CardThumb kind="course" id={course.id} /></View>}
      title={course.title}
      titleLines={2}
      actions={
        <RowButtons>
          <RowAddToList target={{ kind: "course", ref: course.id }} title={course.title} />
          <RowShare label={`分享：${course.title}`} onShare={() => shareLink(course.title, `${ORIGIN}/course/${course.id}`)} />
        </RowButtons>
      }
      onPress={() => router.push(`/course/${course.id}` as never)}
    />
  );
}

export type PersonList = { title: string; url: string; count: number; coverMode: never; coverUrl: string | null; coverBgUrl: string | null; coverColor?: string | null; coverText?: string | null };
export function PersonListRow({ l }: { l: PersonList }) {
  return (
    <CompactRow
      leading={<View style={{ width: 96, borderRadius: radius.sm, overflow: "hidden" }}><ListCover mode={l.coverMode} imageUrl={l.coverUrl} bgUrl={l.coverBgUrl} color={l.coverColor} title={l.title} text={l.coverText} height={54} minFont={8} radius={radius.sm} /></View>}
      title={l.title}
      titleLines={2}
      meta={<MetaLine text={`${l.count} 項`} />}
      actions={<RowButtons><RowShare label={`分享清單：${l.title}`} onShare={() => shareLink(l.title, `${ORIGIN}${l.url}`, undefined, undefined, undefined, { title: l.title })} /></RowButtons>}
      onPress={() => router.push(l.url as never)}
    />
  );
}
