/**
 * 通行證的行動條碼：內容是個人頁的網址，用手機的相機掃也打得開。
 * 每個人一個、永久有效（可以截圖、印出來）；只用來認出是誰，不能拿來登入，也看不到電話、生日。
 */
import { SITES } from "./sites.ts";

/** 公開代碼：TW1234567；夫妻共用同一個編號時，各自後面有 -1、-2。 */
export const PERSON_CODE = /^[A-Za-z]{2}\d{3,20}(?:-\d)?$/;
/** 還沒填會員編號時系統先配的代碼（數字 0 開頭）：網址打得開，但不要把那串數字拿給人看，會以為是他的會員編號。 */
export const isAutoCode = (code: string | null | undefined): boolean => /^[A-Za-z]{2}0/.test(code ?? "");
export const passUrl = (code: string): string => `${SITES.learn}/${code}`;

/** 掃到的字、貼上的網址、手打的編號是哪一個代碼；認不出來回 null。只打數字的當成台灣的編號。 */
export function passCodeOf(text: string): string | null {
  const s = text.trim();
  const url = /^https?:\/\/([^/?#]+)\/(?:people\/)?([^/?#]+)/i.exec(s);
  if (url && !/(^|\.)hglobal1985\.com$|^localhost(:\d+)?$/i.test(url[1]!)) return null;
  const code = url ? url[2]! : /^\d{3,20}(-\d)?$/.test(s) ? `TW${s}` : s;
  return PERSON_CODE.test(code) ? code.toUpperCase() : null;
}
