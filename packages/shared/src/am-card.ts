/**
 * 安麗行動卡（Am-Card）的行動條碼（杜杜龍 2026-12-28）：安麗會員上傳截圖，手機找到條碼在哪裡、把那一塊原封不動裁下來用。
 * 不可以認出裡面的字再重畫一個（杜杜龍 2026-12-28：安麗公司那邊會掃不過）。
 * 裡面的字另外存著（不是機密，杜杜龍 2026-12-28），只用來「掃到這一張是哪一位」：掃碼加好友、掃描條碼都認這一張。
 * 訪客（無安麗會員）不用上傳，直接用系統配給他的編號。
 */
import type { MemberKind } from "./member.ts";
import { passCodeOf } from "./pass.ts";

export const AM_CARD_APP = {
  ios: "https://apps.apple.com/tw/app/id1507758872",
  android: "https://play.google.com/store/apps/details?id=tw.com.amway.mcard2",
} as const;
export type AmCard = { /** 從截圖裁下來的那一塊（data: 開頭的圖）；還沒上傳是 null。 */ img: string | null; /** 掃這一張認得出是他。false＝還沒讀出裡面的字，或同一張已經有別人上傳了。 */ bound: boolean; /** 自己沒有上傳，用的是另一半上傳的（夫妻同一張，杜杜龍 2026-12-28）。 */ shared?: true };
/** 條碼裡的字最多幾個字（一張行動條碼放得下的上限）。 */
export const AM_TEXT_MAX = 4300;
/** 圖最多幾個字；再大手機裡就存不下，沒有網路時打不開。 */
export const AM_CARD_MAX = 350_000;
/** 收不收這張圖。 */
export const isAmCardImg = (v: unknown): v is string => typeof v === "string" && v.length <= AM_CARD_MAX && /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/.test(v);
/** 通行證上要用 Am-Card 的人：安麗會員。 */
export const needsAmCard = (kind: MemberKind): boolean => kind !== "outsider";
/** 這一頁叫什麼（杜杜龍 2026-12-28：「通行證」改成「Am-Card條碼」）。訪客沒有 Am-Card，叫「我的條碼」。 */
export const barcodeName = (kind: MemberKind | null | undefined): string => (kind === "outsider" ? "我的條碼" : "Am-Card條碼");
/** 截圖裡的條碼明顯拿錯了（只在手機上看一眼，不保存）；沒問題回空字串。 */
export function amCardWhy(text: string): string {
  const s = text.trim();
  if (/^https?:/i.test(s) && passCodeOf(s)) return "這是行動大學自己的條碼，請上傳 Am-Card 裡的那一個";
  if (/^https:\/\/(apps\.apple\.com|play\.google\.com)\//i.test(s)) return "這是下載 App 用的條碼，請上傳 Am-Card 裡你自己的那一個";
  return "";
}
