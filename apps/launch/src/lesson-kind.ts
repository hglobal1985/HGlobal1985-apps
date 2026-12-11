/**
 * 單元只有兩種（杜杜龍 2026-12-11 永久統一）：「教材」（kind = 'material'）與「區塊標題」（kind = 'section'）。
 * 舊的「章節」（kind = 'chapter'）已全部轉成教材（migration 0211），程式不可以再用「章節／教材」區分任何規則
 * （堂數、學習進度、成就、搜尋、人物頁、報名規則…）。要判斷「是不是區塊」一律寫 kind = 'section' 或 kind <> 'section'。
 *
 * 「可以學習的教材」全站唯一一份判斷（堂數、總時數、學習進度、完課、成就都用它）：
 * 不是區塊、不是自動多出的「完整版影片」、有影音來源（YouTube／Mux／音檔…）或已設定長度；
 * 只有附件或外部連結的教材（沒有影音、長度 0）不算。
 */
export const learnLessonSql = (l: string) => `(${l}.kind <> 'section' AND ${l}.is_full = 0 AND ((${l}.media_ref IS NOT NULL AND ${l}.media_type <> 'demo') OR ${l}.duration_minutes > 0))`;
