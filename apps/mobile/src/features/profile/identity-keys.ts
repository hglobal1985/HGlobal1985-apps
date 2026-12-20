/**
 * 切換身份時「哪些欄位可以送出」（杜杜龍 2026-12-14 永久）：
 * 不論切到哪一種身份，已經填過的資料一律保留在會員中心；就算在欄位較少的身份按了儲存，
 * 被隱藏的欄位也**絕對不送出**（不送＝不會被清空），之後切回欄位較多的身份，資料會自動回來。
 * 這裡是唯一一份規則，會員自己的面板（profile-prompt.tsx）照它挑要送的欄位；有測試鎖住（tests/identity-keys.test.ts）。
 */
export type ProfileKey = "job_title" | "legal_name" | "display_name" | "contact_email" | "member_number" | "education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "join_date" | "app_referral" | "app_referral_detail";

/** 安麗會員消費者（舊稱安麗新朋友）畫面上有的欄位。 */
export const NEWCOMER_KEYS: readonly ProfileKey[] = ["legal_name", "display_name", "contact_email", "job_title", "join_date", "upline_platinum", "upline_diamond", "app_referral", "app_referral_detail"]; // 系統、中心在消費者畫面上隱藏（杜杜龍 2026-12-14），不送
/** 非安麗會員畫面上有的欄位（推薦來源另外看 refOpen）。 */
export const NON_AMWAY_KEYS: readonly ProfileKey[] = ["legal_name", "display_name", "contact_email", "job_title"]; // Email 三種身份都有（杜杜龍 2026-12-20）

/**
 * 這個欄位在目前身份可不可以送出。
 * amway＝不是非安麗會員；newcomer＝安麗會員消費者；refOpen＝這次能不能寫「如何得知此 App？」（中央 Amway 還開著）。
 */
export function sendableKey(k: ProfileKey, o: { amway: boolean; newcomer: boolean; refOpen: boolean }): boolean {
  if (k === "app_referral" || k === "app_referral_detail") return o.refOpen;
  if (o.newcomer) return NEWCOMER_KEYS.includes(k);
  if (o.amway) return true;
  return NON_AMWAY_KEYS.includes(k);
}
