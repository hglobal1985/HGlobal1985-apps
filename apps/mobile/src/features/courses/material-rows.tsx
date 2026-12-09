import { FULL_ICON } from "./full-icon";
import { unlockLabel } from "./lock-reason";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { type CourseDetail, type Lesson } from "@/api/client";
import { downloadMaterial, isDownloadUrl } from "@/lib/download-material";
import { trackFeature } from "@/lib/feature-track";
import { TYPE_INFO } from "@/features/link-types";
import { minutesText, sizeText } from "@/features/format";
import { LeadCaption } from "@/ui/lead-caption";
import { engine } from "@/features/player/engine";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { lessonHref, lessonShareHref } from "@/lib/lesson-href";
import { shareLink } from "@/lib/share";
import { useTheme } from "@/theme/theme";
import { RowThumb } from "@/ui/row-thumb";
import { ShareIcon } from "@/ui";
import { NowPlayingIcon } from "@/ui/now-playing-icon";
import { UI_SCALE } from "@/theme/ui-scale";
import { LessonMetaLine } from "./lesson-meta";
import { CompactRow, RowButtons } from "./compact-row";
import { BrandIcon } from "@/ui/brand-icon";
import { flashText } from "@/ui/flash-notice";
import { LeadMarks, lessonMarks } from "@/ui/thumb-corner-mark";

/**
 * 「教材列」模組包（杜杜龍 2026-11-20）：教材一列的呈現只有這一份——左側連結類型的官方圖示（YouTube 紅色圖示…）、
 * 日期膠囊接在標題最前面、標題最多 2 行、右側分享鈕、列高與字級統一。
 * 用在：教材卡頁的「其他教材」（`FullVersionList`）。
 * `MaterialRow`＝單列；
 * `listStyle`（預設跟著 `course.isList`）＝只決定分享文字用哪個範本（長相兩邊已統一：日期膠囊、2 行標題、右側加入清單＋分享鈕）；要改教材列的樣子只改這個檔案。
 */

/**
 * 播放清單左側圖示右下角的小徽章（杜杜龍 2026-11-19 學士帽起；2026-12-08 擴大）：安麗公司主辦（A 標誌）、主題、總結、短片，
 * 和列表縮圖右上角同一組標記（`lessonMarks`）；檔案、音檔左側圖示本身已經看得出來（官方 Logo／音符），不再加徽章。沒有自訂圖示時用預設播放圖示加徽章。
 */
function themeBadge(course: CourseDetail, lesson: Lesson, icon: React.ReactElement | undefined, color: string): React.ReactElement | undefined {
  const kinds = lesson.full ? [] : lessonMarks(lesson, course);
  if (!kinds.length) return icon;
  return (
    <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
      {icon ?? <Ionicons name={lesson.locked ? "lock-closed-outline" : lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={32} color={color} />}
      <LeadMarks kinds={kinds} color={color} />
    </View>
  );
}


/** `onBlockedPress`：這一列沒有權限（鎖住、沒有連結）時點下去的動作；系列頁展開內容用它跳到該課程詳細頁（杜杜龍 2026-11-21）。 */
export function MaterialRow({ course, lesson, listStyle, thumbLead, thumbUrl, playingId, onPlay, onBlockedPress }: { course: CourseDetail; lesson: Lesson; listStyle?: boolean; /** 這一堂的影片縮圖網址（Mux 截圖；沒有自己封面時優先於課程封面）。 */ thumbUrl?: string; /** 「縮圖」分頁：左側把圖示換成縮圖（長度壓在縮圖下方），做法與搜尋結果的單元列一致（杜杜龍 2026-12-05）。 */ thumbLead?: boolean; playingId?: string | null; onPlay?: (lessonId: string) => void; onBlockedPress?: () => void }) {
  const { c } = useTheme();
  const ls = listStyle ?? course.isList;
  const link = lesson.linkType && !lesson.full ? lesson : null;
  const playing = !link && playingId === lesson.id;
  const icon = themeBadge(course, lesson, lesson.iconType && !lesson.locked ? <BrandIcon type={lesson.iconType} fallback={TYPE_INFO[lesson.iconType].icon as never} size={30} /> : undefined, c.accent);
  const iconLead = (
    <View style={{ width: Math.round(42 * UI_SCALE), alignItems: "center" }}>
      {playing ? <NowPlayingIcon lessonId={lesson.id} /> : icon ?? (lesson.full && !lesson.locked ? <Ionicons name={FULL_ICON} size={28} color={c.textMuted} /> : <Ionicons name={lesson.locked ? "lock-closed-outline" : lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={28} color={c.textMuted} />)}
      {!playing && !lesson.full && lesson.ready && !lesson.locked ? <LeadCaption text={!link && lesson.minutes > 0 ? minutesText(lesson.minutes) : sizeText(lesson.fileBytes)} /> : null}
    </View>
  );
  const cover = lesson.coverUrl || thumbUrl || course.coverUrl || course.edmUrl;
  const thumbBox = (
    <RowThumb
      url={cover}
      direct={cover === thumbUrl}
      courseId={course.id}
      locked={lesson.locked}
      lockLabel={unlockLabel(course)}
      minutes={!link && !lesson.full && lesson.ready && !lesson.locked ? lesson.minutes : 0}
      fileBytes={!lesson.full && lesson.ready ? lesson.fileBytes : 0}
      marks={lesson.full ? undefined : lessonMarks({ ...lesson, isFile: !!link, isAudio: lesson.kind === "audio" }, course)}
      style={{ alignSelf: "flex-start", marginTop: 2 }}
    >
      {playing ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><NowPlayingIcon lessonId={lesson.id} color="rgba(255,255,255,0.75)" /></View></View> : null}
    </RowThumb>
  );
  const leading = thumbLead ? thumbBox : iconLead;
  const text = ""; // 統一長相（杜杜龍 2026-12-05）：一般課程與純教材的教材列一律同一個樣子（不顯示連結類型文字，類型看左側官方圖示）
  return (
    <CompactRow
      anchor={`anc-${lesson.id}`}
      leading={leading}
      highlight={playing}
      title={lesson.title}
      titleLines={2}
      meta={<LessonMetaLine lesson={lesson} showDate={course.showLessonDates} text={text} />}
      actions={<RowActions course={course} lesson={lesson}>{link?.linkUrl && !isDownloadUrl(link.linkUrl) ? <MaterialShare course={course} lesson={link} /> : lesson.ready && !lesson.locked ? ls ? <ListItemShare course={course} lesson={lesson} /> : <MediaShare course={course} lesson={lesson} /> : null}</RowActions>}
      onPress={
        (link
          ? link.linkUrl
            ? isDownloadUrl(link.linkUrl)
              ? () => (trackFeature("open_material"), void downloadMaterial(link.linkUrl!))
              : () => (trackFeature("open_material"), void Linking.openURL(link.linkUrl!).catch(() => flashText("無法開啟連結")))
            : undefined
          : lesson.locked
            ? undefined
            : playingId === lesson.id
              ? () => engine.toggle()
              : () => (onPlay ? onPlay(lesson.id) : router.push(lessonHref(course.id, lesson.id) as never))) ?? onBlockedPress
      }
    />
  );
}

/** 教材列最右側：「加入我的清單」圓鈕＋分享鈕（杜杜龍 2026-11-21 配方案 1）；鎖住或完整版影片不放加入鈕。 */
export function RowActions({ course, lesson, children }: { course: CourseDetail; lesson: Lesson; children: ReactNode }) {
  const canAdd = !lesson.locked && (lesson.linkUrl || lesson.ready); // 完整版影片也能加入清單，和其他列一致（杜杜龍 2026-12-09）
  if (!canAdd && !children) return null;
  return (
    <RowButtons>
      {canAdd ? <RowAddToList target={{ kind: "lesson", ref: lesson.id, ref2: course.id }} title={lesson.title} /> : null}
      {children}
    </RowButtons>
  );
}

/** 清單每列最右側的「分享」小按鈕（系統預設分享圖示）。 */
export function RowShare({ label, onShare }: { label: string; onShare: () => Promise<"shared" | "copied" | "cancelled"> }) {
  const { c } = useTheme();
  const press = async () => {
    if ((await onShare()) === "copied") flashText("已複製連結");
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} hitSlop={{ top: 8, bottom: 8, left: 3, right: 6 }} style={({ pressed }) => [{ width: 30, height: 28, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.6 }]}>
      <ShareIcon size={22} color={c.accent} />
    </Pressable>
  );
}

/** 教材最右側的「分享」鈕：分享出去的是外部連結本身（文字範本見「設定 > 分享預設值」的教材分享文字）。 */
function MaterialShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享教材：${lesson.title}`} onShare={() => shareLink(lesson.title, lesson.linkUrl!, { teacher: course.speaker ?? "", teacherTitle: course.speakerTitle ?? "", title: course.title }, { title: lesson.title })} />;
}

/** 非清單課程的音檔／影片教材：每一列都有自己的分享鈕（杜杜龍 2026-12-05）；網址帶這一堂的編號，點開直接播放，分享者與標題取這一堂自己的設定。 */
function MediaShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享：${lesson.title}`} onShare={() => shareLink(lesson.title, lessonShareHref(course, lesson.position), { teacher: course.speaker ?? "", title: course.title }, undefined, { sharer: lesson.sharer ?? "", sharerTitle: lesson.sharerTitle ?? "", title: lesson.title })} />;
}

/** 清單卡裡每段影片最右側的「分享」鈕：網址＝清單網址?N（點開直接播放這一段），文字用「設定 > 分享預設值」的清單影片範本。 */
function ListItemShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享影片：${lesson.title}`} onShare={() => shareLink(lesson.title, lessonShareHref(course, lesson.position), undefined, undefined, undefined, { title: course.title, item: lesson.title })} />;
}


/** 區塊（或課程）標題列右側的兩顆鈕（杜杜龍 2026-11-21）：加入我的清單＋分享，和下方每列教材的鈕完全一樣；有 blockId＝整個區塊，沒有＝整門課。 */
export function SectionActions({ courseId, blockId, title, path }: { courseId: string; blockId?: string | null; title: string; path?: string | null }) {
  const base = path ? `/${path}` : `/course/${courseId}`;
  return (
    <RowButtons>
      <RowAddToList target={blockId ? { kind: "lesson", ref: blockId, ref2: courseId } : { kind: "course", ref: courseId }} title={title} />
      <RowShare label={`分享：${title}`} onShare={() => shareLink(title, blockId ? `${base}?block=${blockId}` : base, undefined, { title })} />
    </RowButtons>
  );
}
