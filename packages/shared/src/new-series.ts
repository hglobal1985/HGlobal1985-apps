/**
 * 編輯課程時按「新增系列」：還沒按「發布」以前，系列那一欄先寫成「new:網址名稱/系列名稱」，按下去才真的建立（杜杜龍 2026-12-27）。
 * 這樣放棄不發布，就不會留下空的系列。
 */
import { isReserved, MEMBER_CODE, SLUG } from "./slug.ts";

const MARK = "new:";
export const SERIES_NAME = 60;
export type NewSeries = { name: string; /** 系列的網址名稱；空白＝沒有。 */ slug: string };
export const newSeries = (name: string, slug = ""): string => `${MARK}${slug.trim().toLowerCase()}/${name.replace(/\s+/g, " ").trim().slice(0, SERIES_NAME)}`;
/** 不是「還沒建立的新系列」回 null。 */
export function readNewSeries(v: string): NewSeries | null {
  if (!v.startsWith(MARK)) return null;
  const at = v.indexOf("/");
  const name = at < 0 ? "" : v.slice(at + 1).replace(/\s+/g, " ").trim().slice(0, SERIES_NAME);
  return name ? { name, slug: v.slice(MARK.length, at).trim().toLowerCase() } : null;
}
/** 系列的網址名稱哪裡不對；空白可以。有沒有人用要另外問伺服器。 */
export const slugWhy = (slug: string): string => (!slug ? "" : !SLUG.test(slug) ? "要 2 到 30 個字，只能用英文、數字和「-」" : isReserved(slug) || MEMBER_CODE.test(slug) ? "這個名稱網站自己要用，請換一個" : "");
