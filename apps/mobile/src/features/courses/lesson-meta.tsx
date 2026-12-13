import { eventDays, sharerList } from "@/features/format";
import { MetaLine } from "./compact-row";

/**
 * 【教材第二列模組】（杜杜龍 2026-12-04：改一次、全站教材列同步）
 * 所有「教材／章節」的清單列（課程頁教材列、課程章節列、中心頁清單、搜尋結果單元列）的第二列一律用這個：
 * ① 日期標籤：預設不顯示，課程設定「時間與地點」勾了「教材列顯示活動日期」（lesson.showLessonDates／course.showLessonDates）才顯示；
 * ② 分享者（最多 5 位）：每位一行、前面「·」項目符號、不截斷，太長換行（杜杜龍 2026-12-10）。
 * 要改這一列的樣子或規則，只改這個檔案（與 compact-row.tsx 的 MetaLine），不可在各列表自己拼。
 */
export type LessonMetaData = {
  eventDate?: string | null;
  sharer?: string;
  /** 非會員上台者的真實姓名（顯示用，杜杜龍 2026-12-10）。 */
  sharerShown?: string;
  /** 同一則教材裡的夫妻位置（杜杜龍 2026-12-13 B 款）。 */
  couples?: [number, number][];
  sharerRankName?: string;
  sharerTitle?: string;
  /** 已綁定會員、教材沒手動填時自動顯示的中央資料（手動優先）。 */
  autoRankName?: string;
  autoTitle?: string;
  extraSharers?: { name: string; rankName: string; title: string }[];
};

export function LessonMetaLine({ lesson, showDate, text }: { lesson: LessonMetaData; /** 這個教材所屬課程是否開了「教材列顯示活動日期」。 */ showDate?: boolean; /** 其他說明文字（例如「敬請期待」「連結類型」）。 */ text?: string }) {
  return <MetaLine date={showDate && lesson.eventDate ? eventDays(lesson.eventDate, null) : undefined} text={text || undefined} sharers={sharerList({ sharer: lesson.sharer ?? "", sharerShown: lesson.sharerShown, sharerRankName: lesson.sharerRankName || lesson.autoRankName || "", sharerTitle: lesson.sharerTitle || lesson.autoTitle || "", extraSharers: lesson.extraSharers, couples: lesson.couples })} />;
}
