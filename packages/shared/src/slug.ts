/** 中心、系列、課程的網址名稱（learn.hglobal1985.com/013/5 的 013 和 5）。 */

/** 網站自己的頁面在用、或以前用過的字：中心和系列的網址名稱不可以撞到。 */
const RESERVED = new Set(
  "home find chat me admin album albums rank listen files file channel recipes recipe f r reel reels studio join review-invite line line-bind gate login logout privacy terms support dev assets office api static index app www course courses learn learning notice notices notifications orders order settings achievements auth about c s hq people person series brand center centers comments finder locker locker-join tag open-guide search space invite mode my-lists my-list list lists".split(" "),
);
export const isReserved = (slug: string): boolean => RESERVED.has(slug.toLowerCase());
/** 中心、系列的網址名稱：英文字母、數字，中間可以有 -，2 到 30 個字。 */
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/i;

/** 會員編號：國碼＋數字；夫妻共用一個編號時後面有 -1、-2。 */
export const MEMBER_CODE = /^[A-Za-z]{2}\d{3,20}(-[12])?$/;

/**
 * 課程網址最後的數字，補零和沒補零是同一門課：/013/new-1 ＝ /013/new-001（以前分享出去的兩種都有）。
 * 找課程時依序比這幾種寫法。
 */
export function urlNames(name: string): string[] {
  const m = /^(.*-)(\d+)$/.exec(name);
  return m ? [...new Set([name, `${m[1]}${Number(m[2])}`, `${m[1]}${String(Number(m[2])).padStart(3, "0")}`])] : [name];
}
