import { View } from "react-native";
import { useAutoFold } from "./auto-fold";
import type { CourseDetail, Lesson } from "@/api/client";
import { space } from "@/theme/tokens";
import { Card } from "@/ui";
import { LIST_CARD, ListSection } from "./compact-row";
import { MaterialRow, SectionActions } from "./material-rows";
import { markRow } from "./share-mark";

/**
 * 「檔案」分類標籤【共用模組】（原名「下載」，杜杜龍 2026-12-08 全站改名；2026-11-26 全站設定）：課程卡、清單卡、系列頁展開內容、至尊模式課程頁都用這一份。
 * 規則：只要這張卡有「影片以外」的教材——上傳的檔案或外部連結（PDF、PPT、Word、Excel、圖片、Google 雲端硬碟／文件／簡報、Canva、Notion、一般網頁…）——
 * 就多一個「下載」標籤，把這些教材同步列在裡面（原本的位置照舊、不搬走）；一個都沒有就不出現。YouTube／Vimeo 連結算影片，不算。
 * 要改「什麼算下載」只改 `isDownloadItem`；要改標籤名稱只改 `DOWNLOAD_TAB`。
 */
/**
 * 全站教材頁的三個標準分類標籤（杜杜龍 2026-12-08 全站統一改名）：**列表、縮圖、檔案**（原本叫清單、縮圖、下載）。
 * 課程／清單卡頁、系列頁、中心頁、至尊模式都用這一份名稱；「檔案」沒有內容就不顯示那個標籤。要改名稱只改這裡。
 */
export const VIEW_TAB_LABEL = { list: "列表", thumb: "縮圖", file: "檔案" } as const;
export const DOWNLOAD_TAB = { key: "download" as const, label: VIEW_TAB_LABEL.file };

/** 「非影片」教材（杜杜龍 2026-12-10，編輯模式「檔案」分頁列的就是這些）：上傳檔案、外部連結（YouTube／Vimeo 影片除外），或勾了「開新視窗下載」的教材。 */
export const isFileItem = (l: Lesson): boolean => !!l.material && !l.section && !l.full && (!!l.openNew || (!!l.linkType && l.linkType !== "youtube" && l.linkType !== "vimeo"));
/** 勾了「開新視窗下載」的教材（杜杜龍 2026-12-06；以前是「影片以外的連結或檔案」，沒設定過的舊教材照舊規則自動勾選）：不是區塊標題、不是「完整版影片」。 */
export const isDownloadItem = (l: Lesson): boolean => !!l.material && !l.section && !l.full && !!l.openNew; // 勾了「開新視窗下載」的教材（沒設定過的，影片以外的檔案／連結由伺服器視為已勾選）

/** 其他檢視（清單、縮圖、至尊模式的教材列…）不顯示「下載」的教材——它們只集中放在「下載」分類（杜杜龍 2026-12-06）；編輯模式要看到全部，不要用這個。 */
export function withoutDownloads(course: CourseDetail): CourseDetail {
  return course.lessons.some(isDownloadItem) ? { ...course, lessons: course.lessons.filter((l) => !isDownloadItem(l)) } : course;
}

/** 這張卡「下載」標籤裡的教材（學員只看得到有內容的；管理者全部）；日期新到舊，同日維持原順序，沒有日期的放最後。 */
export function downloadItems(course: CourseDetail): Lesson[] {
  const edit = !!course.can?.edit;
  return course.lessons
    .filter((l) => isDownloadItem(l) && (l.ready || edit || !!l.linkUrl))
    .map((l, i) => ({ l, i }))
    .sort((a, b) => (b.l.eventDate ?? "").localeCompare(a.l.eventDate ?? "") || a.i - b.i)
    .map((x) => x.l);
}

/**
 * 「檔案」標籤的內容（杜杜龍 2026-12-08：和「列表」同一套作法——每個區塊一張卡，上方是區塊名稱＋數量＋加入清單／分享；
 * 沒歸在任何區塊的檔案放最前面那張卡）。區塊照課程原本的順序；區塊裡的檔案日期新到舊、同日維持原順序、沒有日期的放最後。
 */
export function DownloadList({ course, onBlockedPress, markLesson }: { course: CourseDetail; onBlockedPress?: () => void; /** 列表「檔案」點進來：標成金色的那一列（share-mark.tsx，捲動由課程頁的 useScrollToMark 處理）。 */ markLesson?: string }) {
  const keep = new Set(downloadItems(course).map((l) => l.id));
  // 綠色標題列：一頁放得下全部展開、放不下全部收起；要標金色那一列所在的區塊一定展開（杜杜龍 2026-12-09，見 auto-fold.ts）。
  const fold = useAutoFold((id) => !!markLesson && course.lessons.some((l, i) => l.id === markLesson && course.lessons.slice(0, i).reverse().find((x) => x.material && x.section)?.id === id));
  if (!keep.size) return null;
  const lead: Lesson[] = [];
  const blocks: { head: Lesson; items: Lesson[] }[] = [];
  for (const l of course.lessons) {
    if (l.material && l.section) blocks.push({ head: l, items: [] });
    else if (keep.has(l.id)) (blocks.length ? blocks[blocks.length - 1]!.items : lead).push(l);
  }
  const byDate = (items: Lesson[]) =>
    items
      .map((l, i) => ({ l, i }))
      .sort((a, b) => (b.l.eventDate ?? "").localeCompare(a.l.eventDate ?? "") || a.i - b.i)
      .map((x) => x.l);
  const row = (l: Lesson) => markRow(l.id, markLesson, <MaterialRow key={l.id} course={course} lesson={l} listStyle onBlockedPress={onBlockedPress} />);
  return (
    <View ref={fold.ref} onLayout={fold.onLayout} style={[{ gap: space.sm }, fold.style]}>
      {lead.length ? <Card style={LIST_CARD}>{byDate(lead).map(row)}</Card> : null}
      {blocks
        .filter((b) => b.items.length)
        .map((b) => (
          <Card key={b.head.id} style={LIST_CARD}>
            <ListSection title={b.head.title} count={b.items.length} open={fold.isOpen(b.head.id)} onToggle={() => fold.toggle(b.head.id)} actions={<SectionActions courseId={course.id} blockId={b.head.id} title={b.head.title} path={course.pagePath} />} />
            {fold.isOpen(b.head.id) ? byDate(b.items).map(row) : null}
          </Card>
        ))}
    </View>
  );
}
