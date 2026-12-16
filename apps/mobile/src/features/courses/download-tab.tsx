import { View } from "react-native";
import { useAutoFold } from "./auto-fold";
import type { CourseDetail, Lesson } from "@/api/client";
import { courseShareParts } from "@/lib/share";
import { space } from "@/theme/tokens";
import { AppText, Card } from "@/ui";
import { LIST_CARD, ListSection } from "./compact-row";
import { MaterialRow, SectionActions } from "./material-rows";
import { markRow } from "./share-mark";
import { ExtraRow } from "./extra-icons";
import type { GridEdit } from "./lesson-list";

/**
 * 「附件」分類標籤【共用模組】（原名「下載」→2026-12-08「檔案」→2026-12-10「附件」，杜杜龍全站改名；2026-11-26 全站設定）：課程卡、清單卡、系列頁展開內容、至尊模式課程頁都用這一份。
 * 規則：只要這張卡有「影片以外」的教材——上傳的檔案或外部連結（PDF、PPT、Word、Excel、圖片、Google 雲端硬碟／文件／簡報、Canva、Notion、一般網頁…）——
 * 或有任何教材帶了附件（編輯教材的「附件」欄，杜杜龍 2026-12-10），就多一個「附件」標籤，把這些同步列在裡面；一個都沒有就不出現。YouTube／Vimeo 連結算影片，不算。
 * 這些教材**只顯示在「附件」分頁**，「列表」「縮圖」不再出現（杜杜龍 2026-12-12 恢復：附件只會顯示在附件的分類頁；用 `withoutDownloads`，管理者編輯模式照常看到全部）。
 * 要改「什麼算附件」只改 `isDownloadItem`／`hasExtras`；要改標籤名稱只改 `VIEW_TAB_LABEL`。
 */
/**
 * 全站教材頁的三個標準分類標籤（杜杜龍 2026-12-08 全站統一改名；2026-12-10「檔案」再改名「附件」）：**列表、縮圖、附件**（原本叫清單、縮圖、下載）。
 * 課程／清單卡頁、系列頁、中心頁、至尊模式都用這一份名稱；「附件」沒有內容就不顯示那個標籤。要改名稱只改這裡。
 */
export const VIEW_TAB_LABEL = { list: "列表", thumb: "縮圖", file: "附件", amway: "安麗行動大學" } as const;
export const DOWNLOAD_TAB = { key: "download" as const, label: VIEW_TAB_LABEL.file };
/** 「安麗行動大學」分類標籤（杜杜龍 2026-12-11）：卡片裡有 tw.click.amway.com 的連結才出現；這些連結算短片、不算附件。 */
export const AMWAY_TAB = { key: "amway" as const, label: VIEW_TAB_LABEL.amway };

/** 安麗行動大學的連結（連結類型 amway_learn，杜杜龍 2026-12-11）：一律算短片，不列進「附件」，改列在「安麗行動大學」分類。 */
export const isAmwayItem = (l: Lesson): boolean => !!l.material && !l.section && !l.full && l.linkType === "amway_learn";
/** 這張卡要不要顯示「安麗行動大學」分類標籤（學員只算有內容的；管理者全部）。 */
export function hasAmwayTab(course: CourseDetail): boolean {
  const edit = !!course.can?.edit;
  return course.lessons.some((l) => isAmwayItem(l) && (l.ready || edit || !!l.linkUrl));
}

/** 「非影片」教材（杜杜龍 2026-12-10，編輯模式「附件」分頁列的就是這些）：上傳檔案、外部連結（YouTube／Vimeo 影片除外），或勾了「開新視窗下載」的教材。 */
export const isFileItem = (l: Lesson): boolean => !!l.material && !l.section && !l.full && (!!l.openNew || (!!l.linkType && l.linkType !== "youtube" && l.linkType !== "vimeo" && l.linkType !== "odysee"));
/** 勾了「開新視窗下載」的教材（杜杜龍 2026-12-06；以前是「影片以外的連結或檔案」，沒設定過的舊教材照舊規則自動勾選）：不是區塊標題、不是「完整版影片」。 */
export const isDownloadItem = (l: Lesson): boolean => !!l.material && !l.section && !l.full && !!l.openNew && l.linkType !== "amway_learn"; // 勾了「開新視窗下載」的教材（沒設定過的，影片以外的檔案／連結由伺服器視為已勾選）

/** 「列表」「縮圖」等其他檢視用：拿掉「附件」分頁裡的教材（杜杜龍 2026-12-12：附件只會顯示在附件的分類頁）。 */
export function withoutDownloads(course: CourseDetail): CourseDetail {
  return course.lessons.some(isDownloadItem) ? { ...course, lessons: course.lessons.filter((l) => !isDownloadItem(l)) } : course;
}

/** 帶了附件的教材（杜杜龍 2026-12-10，lesson_extras）：附件同步列在「附件」分類，教材本身仍在原位。 */
export const hasExtras = (l: Lesson): boolean => !l.section && !!l.extras?.length;

/** 這張卡要不要顯示「附件」分類標籤：有影片以外的教材，或有任何教材帶了附件。 */
export function hasFileTab(course: CourseDetail): boolean {
  return downloadItems(course).length > 0 || course.lessons.some(hasExtras);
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
 * 「附件」標籤的內容（杜杜龍 2026-12-08：和「列表」同一套作法——每個區塊一張卡，上方是區塊名稱＋數量＋加入清單／分享；
 * 沒歸在任何區塊的檔案放最前面那張卡）。區塊照課程原本的順序；區塊裡的檔案日期新到舊、同日維持原順序、沒有日期的放最後。
 * 教材的附件（杜杜龍 2026-12-10）跟在它所屬的教材後面（同一個區塊、同一個日期排序），一個附件一列。
 */
export function DownloadList({ course, onBlockedPress, markLesson, foldInit, foldTrack, amway, edit }: { course: CourseDetail; /** 課程頁編輯模式（杜杜龍 2026-12-13 展示頁和編輯頁同一套版面）：右側換成編輯鈕（依日期排序，不能上下移）、每個區塊都列出來（才能新增）、區塊最下面多「新增教材」。 */ edit?: GridEdit; /** 改列「安麗行動大學」分類（杜杜龍 2026-12-11）：只列安麗行動大學的連結，不列附件。 */ amway?: boolean; onBlockedPress?: () => void; /** 列表「附件」點進來：標成金色的那一列（share-mark.tsx，捲動由課程頁的 useScrollToMark 處理）。 */ markLesson?: string; /** 同一個區塊在「列表」「縮圖」「附件」的展開／收起同步（杜杜龍 2026-12-11）：進來時照這份展開。 */ foldInit?: Record<string, boolean>; /** 這裡展開／收起後寫回去（只改這裡有的區塊，其他區塊的狀態保留）。 */ foldTrack?: { current: Record<string, boolean> } }) {
  const canEdit = !!course.can?.edit;
  const keep = new Set((amway ? course.lessons.filter((l) => isAmwayItem(l) && (l.ready || canEdit || !!l.linkUrl)) : downloadItems(course)).map((l) => l.id));
  const any = keep.size > 0 || (!amway && course.lessons.some(hasExtras));
  // 綠色標題列：一頁放得下全部展開、放不下全部收起；要標金色那一列所在的區塊一定展開（杜杜龍 2026-12-09，見 auto-fold.ts）。
  const fold = useAutoFold((id) => !!markLesson && course.lessons.some((l, i) => l.id === markLesson && course.lessons.slice(0, i).reverse().find((x) => x.material && x.section)?.id === id), foldInit);
  if (!any && !edit) return null;
  // 每一項＝一個教材，或某個教材的一個附件（x）；i＝原本的順序（附件緊跟在它的教材後面）。
  type Entry = { l: Lesson; x?: NonNullable<Lesson["extras"]>[number]; i: number };
  const lead: Entry[] = [];
  const blocks: { head: Lesson; items: Entry[] }[] = [];
  let n = 0;
  for (const l of course.lessons) {
    if (l.material && l.section) {
      blocks.push({ head: l, items: [] });
      continue;
    }
    const into = blocks.length ? blocks[blocks.length - 1]!.items : lead;
    if (keep.has(l.id)) into.push({ l, i: n++ });
    for (const x of !amway && hasExtras(l) ? l.extras! : []) into.push({ l, x, i: n++ });
  }
  const byDate = (items: Entry[]) => [...items].sort((a, b) => (b.l.eventDate ?? "").localeCompare(a.l.eventDate ?? "") || a.i - b.i);
  const row = (e: Entry) => (e.x ? <ExtraRow key={`x-${e.x.id}`} course={course} lesson={e.l} extra={e.x} /> : markRow(e.l.id, markLesson, <MaterialRow key={e.l.id} course={course} lesson={e.l} listStyle hideExtras onBlockedPress={onBlockedPress} edit={edit ? { side: true, onPress: () => edit.onRowPress(e.l), tools: edit.rowTools(e.l, true, true) } : undefined} />));
  if (foldTrack) for (const b of blocks) foldTrack.current[b.head.id] = fold.isOpen(b.head.id);
  return (
    <View ref={fold.ref} onLayout={fold.onLayout} style={[{ gap: space.sm }, fold.style]}>
      {lead.length ? <Card style={LIST_CARD}>{byDate(lead).map(row)}{edit ? edit.panelFoot(null, true) : null}</Card> : null}
      {blocks
        .filter((b) => b.items.length || edit)
        .map((b) => {
          const named = !!b.head.title.trim() || !!edit?.headTools;
          return (
          <Card key={b.head.id} style={LIST_CARD}>
            {/* 區塊名稱空白＝不顯示標題列、一直展開（杜杜龍 2026-12-11）；編輯模式一律有標題列（才能移動、編輯）。 */}
            {named ? <ListSection title={b.head.title.trim() || "（無標題，前台不顯示）"} count={b.items.length} open={fold.isOpen(b.head.id)} onToggle={() => fold.toggle(b.head.id)} actions={edit?.headTools ? edit.headTools(b.head) : <SectionActions courseId={course.id} blockId={b.head.id} blockNo={b.head.blockNo} title={b.head.title} path={course.pagePath} parts={[...courseShareParts(course), b.head.title]} />} /> : null}
            {!named || fold.isOpen(b.head.id) ? (
              <>
                {b.items.length ? byDate(b.items).map(row) : <AppText variant="callout" tone="muted" style={{ padding: space.md }}>{amway ? "這個區塊沒有安麗行動大學的連結" : "這個區塊沒有附件"}</AppText>}
                {edit ? edit.panelFoot(b.head, true) : null}
              </>
            ) : null}
          </Card>
          );
        })}
      {edit?.after}
    </View>
  );
}
