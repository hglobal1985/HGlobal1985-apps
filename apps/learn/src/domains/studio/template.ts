/** 系列範本：這個系列的新卡預設帶什麼。每次「一次套用到整個系列」的欄位都會記進來。 */
import { APPLY_GROUPS, type CourseFields } from "../../shared.ts";

export const PRICE_FIELDS: ReadonlySet<string> = new Set(["price", "priceTba", "diamondFree", "early"]);
export const APPLY_FIELDS: ReadonlySet<string> = new Set(APPLY_GROUPS.flatMap((g) => [...g.fields]));

/** 存的時候就是新的欄位名稱；搬過來的舊範本由搬資料的程式轉好。 */
export type Template = Partial<CourseFields>;
export const fromTemplate = (t: Template): Partial<CourseFields> => Object.fromEntries(Object.entries(t).filter(([k, v]) => APPLY_FIELDS.has(k) && v !== undefined && k !== "status"));
