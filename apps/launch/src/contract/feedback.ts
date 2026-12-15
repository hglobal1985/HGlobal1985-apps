/**
 * 問題回報（杜杜龍 2026-12-15；規則見 docs/rules/feedback.md）：測試開發期間，會員在任何一頁按左下角「回報」，
 * 背景存畫面截圖＋說明＋錄音＋當下的頁面資料。整個功能掛在功能開關 FEEDBACK_FLAG 上，正式上線後關掉開關按鈕就整站消失。
 */
export const FEEDBACK_FLAG = "feedback_report";
export type FeedbackKind = "problem" | "idea";
export const FEEDBACK_KINDS: { key: FeedbackKind; label: string; icon: string; hint: string }[] = [
  { key: "problem", label: "問題", icon: "alert-circle-outline", hint: "按了沒反應、當機、顯示不對、跑版" },
  { key: "idea", label: "建議", icon: "bulb-outline", hint: "想要的功能、可以更好用的地方" },
];
export type FeedbackStatus = "new" | "doing" | "done" | "skip";
export const FEEDBACK_STATUS: { key: FeedbackStatus; label: string }[] = [
  { key: "new", label: "待處理" },
  { key: "doing", label: "處理中" },
  { key: "done", label: "已解決" },
  { key: "skip", label: "不處理" },
];
/** 錄音最長幾秒、截圖與錄音檔案上限。 */
export const FEEDBACK_AUDIO_SEC = 60;
export const FEEDBACK_FILE_MAX = 4 * 1024 * 1024;
/** 已解決／不處理後，截圖與錄音保存幾天。 */
export const FEEDBACK_KEEP_DAYS = 90;
/** 自動附上的資料（前端收集，後端只存、不判斷）。 */
export type FeedbackInfo = { ua?: string; screen?: string; viewport?: string; version?: string; mode?: string; preview?: boolean; platform?: string; standalone?: boolean; lang?: string; online?: boolean };
export type FeedbackItem = { id: string; memberSub: string; memberName: string; kind: FeedbackKind; body: string; page: string; info: FeedbackInfo; hasShot: boolean; hasAudio: boolean; audioText: string; status: FeedbackStatus; reply: string; handledAt: string | null; createdAt: string };
export type FeedbackList = { items: FeedbackItem[]; counts: Record<FeedbackStatus, number>; notify: boolean };
/** 已解決時通知回報人的感謝文（站內通知＋Email 共用）。 */
export const FEEDBACK_THANKS = "謝謝你花時間幫忙回報，你回報的內容已經處理好了。有你的幫忙，寰宇行動大學才能越來越好用！點這則通知可以回到當時的頁面再確認一次，如果還有問題，歡迎再按「回報」告訴我們。";
