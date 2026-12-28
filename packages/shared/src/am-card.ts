/**
 * 安麗行動卡（Am-Card）的行動條碼（杜杜龍 2026-12-28）：安麗會員在通行證上傳截圖，手機自己認出條碼裡的字，照原樣重畫一個清楚的。
 * 訪客（無安麗會員）不用上傳，直接用系統配給他的編號。
 */
import type { MemberKind } from "./member.ts";
import { passCodeOf } from "./pass.ts";

export const AM_CARD_APP = {
  ios: "https://apps.apple.com/tw/app/id1507758872",
  android: "https://play.google.com/store/apps/details?id=tw.com.amway.mcard2",
} as const;
export type AmCard = { /** 條碼裡的字；還沒上傳是 null。 */ text: string | null };
/** 行動條碼最多就放得下這麼多字。 */
export const AM_CARD_MAX = 1200;
/** 通行證上要用 Am-Card 的人：安麗會員。 */
export const needsAmCard = (kind: MemberKind): boolean => kind !== "outsider";
/** 這一頁叫什麼（杜杜龍 2026-12-28：「通行證」改成「Am-Card條碼」）。訪客沒有 Am-Card，叫「我的條碼」。 */
export const barcodeName = (kind: MemberKind | null | undefined): string => (kind === "outsider" ? "我的條碼" : "Am-Card條碼");
/** 這串字能不能當 Am-Card 的條碼；不行就說原因。 */
export function amCardWhy(text: string): string {
  if (!text.trim()) return "這張圖裡找不到 QR code，請換一張截圖";
  if (text.length > AM_CARD_MAX) return "這個 QR code 的內容太長了，請確認是不是 Am-Card 的";
  if (/^https?:/i.test(text.trim()) && passCodeOf(text)) return "這是行動大學自己的條碼，請上傳 Am-Card 裡的那一個";
  if (/^https:\/\/(apps\.apple\.com|play\.google\.com)\//i.test(text.trim())) return "這是下載 App 用的條碼，請上傳 Am-Card 裡你自己的那一個";
  return "";
}
