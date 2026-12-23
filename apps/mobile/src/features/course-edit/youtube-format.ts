/**
 * YouTube 匯入／同步的教材命名規則常數（獨立小檔：管理頁只要這兩個字串，不必把整個 youtube-import 面板載進主程式）。
 */
/** 「教材名稱＝YouTube 影片名稱」勾選時使用的命名規則（{標題}＝影片原標題）。 */
export const TITLE_ONLY = "{標題}";
/** 教材名稱＝影片上傳日期（杜杜龍 2026-12-06），例如「2026年11月16日」；用 YouTube 的上傳日期，不看標題。 */
export const UPLOAD_DATE = "{上傳日期}";
/** 同步完的一句話：「已同步 3 支新影片，略過 1 支重複的」。設定頁與課程頁共用。 */
export const syncDone = (r: { imported?: number; skipped?: number; note?: string }, did: string, tail = ""): string =>
  r.imported ? `${did} ${r.imported} 支${did === "已同步" ? "新" : ""}影片${r.skipped ? `，略過 ${r.skipped} 支重複的` : ""}${tail}` : r.skipped ? `沒有新的影片（略過 ${r.skipped} 支重複的）` : r.note || "沒有新的影片";
