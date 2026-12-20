import { openLinkUrl } from "@/lib/open-link";
import { Pressable, StyleSheet, View } from "react-native";
import type { Attachment, CourseDetail, Lesson } from "@/api/client";
import { eventDays } from "@/features/format";
import { TYPE_INFO } from "@/features/link-types";
import { downloadMaterial, isDownloadUrl } from "@/lib/download-material";
import { trackFeature } from "@/lib/feature-track";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { MarkIcon } from "@/ui/thumb-corner-mark";
import { BrandIcon } from "@/ui/brand-icon";
import { flashText } from "@/ui/flash-notice";
import { CompactRow, MetaLine } from "./compact-row";
import { RowActions, RowShare } from "./material-rows";
import { lessonShareHref } from "@/lib/lesson-href";
import { shareLesson } from "@/lib/share";
import { LEAD_FACE, LessonLead } from "./lead-face";
import { DownloadButton, FileNowPlaying, extraFileMedia, playFileItem, useFilePlaying } from "@/features/file-play/row-parts";

/**
 * 【教材附件的前台顯示】（杜杜龍 2026-12-10，附件在編輯教材面板的「附件」欄新增，資料表 lesson_extras）：
 * ① `ExtraIcons`：教材列最後一行文字下方的一排小圖示（附件類型的官方 Logo），只有圖示、沒有文字，點了直接下載（檔案）或開新視窗（網址）。
 * ② `ExtraRow`：「附件」分類標籤裡的一列（圖示＋附件名稱＋屬於哪個教材）。
 * 沒有權限（伺服器不給網址）時點了只顯示一句提示。要改附件的樣子或點擊行為只改這個檔案。
 */
export function openExtra(x: Attachment, lockedHint = "報名或取得權限後才能打開附件") {
  if (!x.url) return flashText(lockedHint);
  const fm = extraFileMedia(x);
  if (fm) return playFileItem(x.id, x.url, x.name, fm); // 影片／音檔：在上方封面處直接播放（杜杜龍 2026-12-12）
  trackFeature("open_material");
  if (isDownloadUrl(x.url)) return void downloadMaterial(x.url);
  void openLinkUrl(x.url).catch(() => flashText("無法開啟連結"));
}

/** 附件圖示的「高度」（杜杜龍 2026-12-10：全部高度一致、不是寬度一致；iShare 不再特別大）。 */
const ICON = Math.round(22 * UI_SCALE);

export function ExtraIcons({ lesson }: { lesson: Pick<Lesson, "extras"> }) {
  const list = lesson.extras ?? [];
  if (!list.length) return null;
  return (
    <View style={styles.row}>
      {list.map((x) => (
        <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.kind === "file" ? "下載" : "打開"}附件：${x.name}`} onPress={() => openExtra(x)} hitSlop={4} style={({ pressed }) => [styles.hit, pressed && { opacity: 0.6 }]}>
          <BrandIcon type={x.type} fallback={TYPE_INFO[x.type].icon as never} size={ICON} official fitHeight />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * 附件的來源教材前面的迴紋針（杜杜龍 2026-12-10）：和縮圖上「檔案」小標記同一款（thumb-corner-mark 的 MarkIcon kind="file"），
 * 灰色；來源只寫教材名稱、不加「」、強制一行（太長「…」）。
 */
export function ExtraSourceClip({ size = 15 }: { size?: number }) {
  const { c } = useTheme();
  return <MarkIcon kind="file" size={size} color={c.textMuted} />;
}

/** 「附件」分類標籤的一列：左側附件類型圖示、標題是附件名稱、第二行寫它屬於哪個教材。 */
export function ExtraRow({ course, lesson, extra }: { course: CourseDetail; lesson: Lesson; extra: Attachment }) {
  // 影片／音檔附件（杜杜龍 2026-12-12，file-play 模組）：左側播放三角形／音符、點了在上方封面處播放、右側下載鈕。
  const fm = extraFileMedia(extra);
  const playing = useFilePlaying(extra.id);
  return (
    <CompactRow
      anchor={`anc-x-${extra.id}`}
      highlight={playing}
      leading={
        <View style={{ width: Math.round(42 * UI_SCALE), alignItems: "center" }}>
          {playing ? <FileNowPlaying size={LEAD_FACE} /> : fm ? <LessonLead lesson={{ kind: fm, sharer: "" }} /> : <BrandIcon type={extra.type} fallback={TYPE_INFO[extra.type].icon as never} size={Math.round(24 * UI_SCALE)} official fitHeight />}
        </View>
      }
      // 右側按鈕和影片教材列同一組（杜杜龍 2026-12-21「檔案類型跟影片類型右邊的功能 icon 要一樣」）：下載（檔案）＋加入我的最愛＋分享。
      actions={
        <RowActions course={course} lesson={lesson} lead={extra.kind === "file" && extra.url && isDownloadUrl(extra.url) ? <DownloadButton url={extra.url} title={extra.name} /> : undefined}>
          {!lesson.locked ? <RowShare label={`分享：${extra.name}`} onShare={() => shareLesson(course.title, lesson, lessonShareHref(course, lesson))} /> : null}
        </RowActions>
      }
      title={extra.name}
      titleLines={2}
      meta={<MetaLine date={course.showLessonDates && lesson.eventDate ? eventDays(lesson.eventDate, null) : undefined} lead={<ExtraSourceClip />} text={lesson.title} />}
      label={`${fm ? "播放" : extra.kind === "file" ? "下載" : "打開"}附件：${extra.name}`}
      onPress={() => openExtra(extra)}
    />
  );
}

const styles = StyleSheet.create({
  // 附件圖示靠右對齊（杜杜龍 2026-12-10）。
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 2, marginTop: 2, marginRight: -6 },
  hit: { minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" },
});
