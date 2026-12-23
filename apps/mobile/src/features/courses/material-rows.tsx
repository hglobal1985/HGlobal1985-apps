import { openLinkUrl } from "@/lib/open-link";
import { TagLine, useTagsChanged } from "@/ui/tag-line";
import { useCallback } from "react";
import { useApi } from "@/state/session";
import { unlockLabel } from "./lock-reason";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { type CourseDetail, type Lesson, type ShareParts } from "@/api/client";
import { downloadMaterial, isDownloadUrl } from "@/lib/download-material";
import { trackFeature } from "@/lib/feature-track";
import { minutesText, sizeText } from "@/features/format";
import { useFileMinutes } from "@/features/file-play/duration";
import { engine } from "@/features/player/engine";
import { LikePill } from "@/features/likes/like-pill";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { lessonHref, lessonShareHref } from "@/lib/lesson-href";
import { shareLesson, shareLink } from "@/lib/share";
import { useTheme } from "@/theme/theme";
import { iconPx } from "@/lib/icon-px";
import { ROW_THUMB_STYLE, RowThumb } from "@/ui/row-thumb";
import { ShareIcon } from "@/ui";
import { NowPlayingIcon } from "@/ui/now-playing-icon";
import { UI_SCALE } from "@/theme/ui-scale";
import { LessonMetaLine } from "./lesson-meta";
import { CompactRow, RowButtons } from "./compact-row";
import { flashText } from "@/ui/flash-notice";
import { LEAD_FACE, LessonLead } from "./lead-face";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { ExtraIcons } from "./extra-icons";
import { DownloadButton, FileNowPlaying, lessonFileMedia, playFileItem, useFilePlaying } from "@/features/file-play/row-parts";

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

/** `onBlockedPress`：這一列沒有權限（鎖住、沒有連結）時點下去的動作；系列頁展開內容用它跳到該課程詳細頁（杜杜龍 2026-11-21）。 */
export function MaterialRow({ course, lesson, listStyle, thumbLead, thumbUrl, playingId, onPlay, onBlockedPress, hideExtras, edit }: { course: CourseDetail; lesson: Lesson; listStyle?: boolean; /** 縮圖分頁的編輯狀態（杜杜龍 2026-12-10）：點這一列＝打開編輯面板，文字下方多一排編輯鈕；其他長相和瀏覽時一樣。 */ edit?: { onPress: () => void; tools: ReactNode; /** 編輯鈕放右上角（列表編輯，杜杜龍 2026-12-11）；不傳＝文字下方（縮圖）。 */ side?: boolean }; /** 不顯示附件小圖示（「附件」分頁裡附件已經各自一列）。 */ hideExtras?: boolean; /** 這一堂的影片縮圖網址（Mux 截圖；沒有自己封面時優先於課程封面）。 */ thumbUrl?: string; /** 「縮圖」分頁：左側把圖示換成縮圖（長度壓在縮圖下方），做法與搜尋結果的單元列一致（杜杜龍 2026-12-05）。 */ thumbLead?: boolean; playingId?: string | null; onPlay?: (lessonId: string) => void; onBlockedPress?: () => void }) {
  const ls = listStyle ?? course.isList;
  const link = lesson.linkType && !lesson.full ? lesson : null;
  const playing = !link && playingId === lesson.id;
  // 附件裡的影片／音檔（杜杜龍 2026-12-12，file-play 模組）：左側統一播放三角形／音符、點了在上方封面處播放、右側多一顆下載鈕。
  const fm = edit ? undefined : lessonFileMedia(lesson);
  const filePlaying = useFilePlaying(lesson.id);
  // 上傳的影片／音檔放在列表時（杜杜龍 2026-12-19「為什麼陳雯詠沒有大頭照？」）：左側和其他影片一樣顯示分享者大頭照（編輯模式也是），
  // 沒有大頭照才顯示播放三角形／音符；不顯示「檔案」的圖示。
  const media = lessonFileMedia(lesson);
  const leadLesson = media ? { ...lesson, iconType: undefined, kind: media } : lesson;
  // 影音檔：小字顯示時間長度，不顯示檔案大小（杜杜龍 2026-12-21，file-play/duration.ts 量長度）。
  const fileMin = useFileMinutes(lesson.id, lesson.linkUrl, media);
  const sizeOrLen = media ? (fileMin > 0 ? minutesText(fileMin) : "") : sizeText(lesson.fileBytes);
  // 有大頭照才把播放符號疊在照片上；沒有照片（播放三角形圖示）就照舊換成播放中圖示，避免兩個符號疊在一起。
  const hasFace = !!(leadLesson.sharerFace || leadLesson.sharerFaceUrls?.length);
  const lead = <LessonLead lesson={leadLesson} marks={lessonMarks(lesson, course)} done={!!lesson.completed && !lesson.locked} locked={!!lesson.locked} caption={!lesson.full && lesson.ready ? (!link && lesson.minutes > 0 ? minutesText(lesson.minutes) : sizeOrLen) : ""} />;
  // 左側圖示＝全站唯一模組 LessonLead（杜杜龍 2026-12-09）：連結類型官方 Logo，其他＝分享者大頭照或播放三角形；右下角徽章；底下淡色長度／檔案大小。
  const iconLead = (
    <View style={{ width: Math.round(42 * UI_SCALE), alignItems: "center" }}>
      {/* 播放中／暫停：保留大頭照，播放符號疊在中間（杜杜龍 2026-12-21，NowPlayingIcon face）。 */}
      {playing ? <NowPlayingIcon lessonId={lesson.id} size={LEAD_FACE} face={hasFace ? lead : undefined} /> : filePlaying ? <FileNowPlaying size={LEAD_FACE} face={hasFace ? lead : undefined} /> : lead}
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
      // 縮圖一律同一個模組（杜杜龍 2026-12-21「不要做補丁」）：上傳的影音、完整版影片也和其他影片一樣顯示縮圖＋長度。
      minutes={(!link || media) && lesson.ready && !lesson.locked ? (media ? fileMin : lesson.minutes) : 0}
      fileBytes={!lesson.full && lesson.ready && !media ? lesson.fileBytes : 0}
      marks={lessonMarks({ ...lesson, isFile: !!link, isAudio: lesson.kind === "audio" }, course)}
      style={{ alignSelf: "flex-start", marginTop: 2 }}
    >
      {playing ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><NowPlayingIcon lessonId={lesson.id} color="rgba(255,255,255,0.75)" /></View></View> : null}
    </RowThumb>
  );
  // 「縮圖」分頁的非影片教材（網頁、PDF、Google 文件…連結或檔案）：一律只顯示教材類別的圖示，不用封面圖（杜杜龍 2026-12-10）；
  // 外框和縮圖同寬同高（96、16:9），標題才和其他列對齊；YouTube、Vimeo 連結算影片，照樣用縮圖。
  const typeOnly = !media && !!link && link.linkType !== "youtube" && link.linkType !== "vimeo"; // 上傳的影音檔和其他影片同一個縮圖模組（杜杜龍 2026-12-21）
  const typeBox = (
    <View style={{ width: ROW_THUMB_STYLE.width, aspectRatio: 16 / 9, alignSelf: "flex-start", marginTop: 2, alignItems: "center", justifyContent: "center" }}>
      {filePlaying ? <FileNowPlaying size={LEAD_FACE} face={!hasFace ? undefined : <LessonLead lesson={leadLesson} marks={lessonMarks(lesson, course)} done={!!lesson.completed && !lesson.locked} locked={!!lesson.locked} caption={lesson.ready ? sizeOrLen : ""} logoSize={36} />} /> : <LessonLead lesson={leadLesson} marks={lessonMarks(lesson, course)} done={!!lesson.completed && !lesson.locked} locked={!!lesson.locked} caption={lesson.ready ? sizeOrLen : ""} logoSize={36} />}
    </View>
  );
  const leading = thumbLead ? (typeOnly ? typeBox : thumbBox) : iconLead;
  const text = ""; // 統一長相（杜杜龍 2026-12-05）：一般課程與純教材的教材列一律同一個樣子（不顯示連結類型文字，類型看左側官方圖示）
  return (
    <CompactRow
      anchor={`anc-${lesson.id}`}
      leading={leading}
      highlight={playing || filePlaying}
      title={lesson.title}
      titleLines={2}
      meta={
        <>
          <LessonMetaLine lesson={lesson} showDate={course.showLessonDates} text={text} />
          {/* 附件小圖示（杜杜龍 2026-12-10）：最後一行文字下方，只有圖示，點了下載或開新視窗。 */}
          {/* 附件檔案貼的標籤（杜杜龍 2026-12-21）：很小的字、超過四個字用「…」，點了冒「去看看」。 */}
          <LessonTags courseId={course.id} lessonId={lesson.id} />
          {hideExtras ? null : <ExtraIcons lesson={lesson} />}
          {edit && !edit.side ? edit.tools : null}
        </>
      }
      corner={edit || !(lesson.ready || lesson.linkUrl) ? undefined : <LikePill lesson={lesson} />}
      // 編輯狀態：右側的「加入清單、分享」換成文字下方的一排編輯鈕（和區塊標題列同一個原則，杜杜龍 2026-12-10）。
      actions={edit ? (edit.side ? edit.tools : undefined) : <RowActions course={course} lesson={lesson} lead={fm ? <DownloadButton url={lesson.linkUrl!} title={lesson.title} /> : undefined}>{link?.linkUrl && !isDownloadUrl(link.linkUrl) ? <MaterialShare course={course} lesson={link} /> : lesson.ready && !lesson.locked ? ls ? <ListItemShare course={course} lesson={lesson} /> : <MediaShare course={course} lesson={lesson} /> : null}</RowActions>}
      onPress={
        edit ? edit.onPress : (link
          ? link.linkUrl
            ? fm
              ? () => playFileItem(lesson.id, link.linkUrl!, lesson.title, fm)
              : isDownloadUrl(link.linkUrl)
              ? () => (trackFeature("open_material"), void downloadMaterial(link.linkUrl!))
              : () => (trackFeature("open_material"), void openLinkUrl(link.linkUrl!).catch(() => flashText("無法開啟連結")))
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

/** 教材列最右側：「加入我的最愛」圓鈕＋分享鈕（杜杜龍 2026-11-21 配方案 1）；鎖住或完整版影片不放加入鈕。 */
export function RowActions({ course, lesson, children, lead }: { course: CourseDetail; lesson: Lesson; children: ReactNode; /** 放在「加入我的最愛」左邊（附件影音的下載鈕，杜杜龍 2026-12-12）。 */ lead?: ReactNode }) {
  const canAdd = !lesson.locked && (lesson.linkUrl || lesson.ready); // 完整版影片也能加入清單，和其他列一致（杜杜龍 2026-12-09）
  if (!canAdd && !children && !lead) return null;
  return (
    <RowButtons>
      {lead}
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
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} hitSlop={{ top: 8, bottom: 8, left: 3, right: 6 }} style={({ pressed }) => [{ width: iconPx(22) + 8, height: iconPx(22) + 6, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.6 }]}>
      <ShareIcon size={22} color={c.accent} />
    </Pressable>
  );
}

/** 教材最右側的「分享」鈕：分享出去的是外部連結本身（文字範本見「設定 > 分享預設值」的教材分享文字）。 */
function MaterialShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享教材：${lesson.title}`} onShare={() => shareLesson(course.title, lesson, lesson.linkUrl!)} />;
}

/** 非清單課程的音檔／影片教材：每一列都有自己的分享鈕（杜杜龍 2026-12-05）；網址帶這一堂的編號，點開直接播放，分享者與標題取這一堂自己的設定。 */
function MediaShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享：${lesson.title}`} onShare={() => shareLesson(course.title, lesson, lessonShareHref(course, lesson))} />;
}

/** 清單卡裡每段影片最右側的「分享」鈕：網址＝清單網址?N（點開直接播放這一段），文字用「設定 > 分享預設值」的清單影片範本。 */
function ListItemShare({ course, lesson }: { course: CourseDetail; lesson: Lesson }) {
  return <RowShare label={`分享影片：${lesson.title}`} onShare={() => shareLesson(course.title, lesson, lessonShareHref(course, lesson))} />;
}


/** 區塊（或課程）標題列右側的兩顆鈕（杜杜龍 2026-11-21）：加入我的最愛＋分享，和下方每列教材的鈕完全一樣；有 blockId＝整個區塊，沒有＝整門課。 */
export function SectionActions({ courseId, blockId, blockNo, title, path, parts }: { courseId: string; blockId?: string | null; /** 區塊永久編號：分享網址＝課程網址?b=數字（杜杜龍 2026-12-12）；還沒配號才用 ?block=區塊id。 */ blockNo?: number | null; title: string; path?: string | null; /** 分享文字的名稱段落（系列、課程、區塊；杜杜龍 2026-12-12）；沒給就只用 title。 */ parts?: ShareParts }) {
  const base = path ? `/${path}` : `/course/${courseId}`;
  return (
    <RowButtons>
      <RowAddToList target={blockId ? { kind: "lesson", ref: blockId, ref2: courseId } : { kind: "course", ref: courseId }} title={title} />
      <RowShare label={`分享：${title}`} onShare={() => shareLink(title, blockId ? (blockNo ? `${base}?b=${blockNo}` : `${base}?block=${blockId}`) : base, parts ?? [title])} />
    </RowButtons>
  );
}

/** 教材列檔名下方的小標籤：整門課一次抓（useApi 同網址共用快取，每列不會各自發請求）。 */
function LessonTags({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const { data, reload } = useApi<Record<string, { id: string; name: string }[]>>(`/files/course-tags/${courseId}`);
  useTagsChanged(useCallback(() => reload(), [reload]));
  const tags = data?.[lessonId];
  if (!tags?.length) return null;
  return <TagLine tags={tags} onGo={(id) => router.push(`/files?brand=${encodeURIComponent(id)}` as never)} />;
}
