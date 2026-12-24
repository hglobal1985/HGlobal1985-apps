/** 用量保全（杜杜龍 2026-12-24）：背景工作已自動暫停。at＝從什麼時候開始（毫秒）、reason＝原因（保全給的，直接顯示）。 */
export type GuardPause = { at: number; reason: string };
/** 畫面上還沒做完的背景工作，暫停中一律寫這句，不可以標成失敗。 */
export const GUARD_WAIT_TEXT = "已暫停，等待恢復";
/** 杜杜龍按「恢復」的地方（會員中心用量頁）。 */
export const GUARD_PAGE = "https://id.hglobal1985.com/admin#usage";
/** GET /admin/guard */
export type GuardStatus = { paused: GuardPause | null };
