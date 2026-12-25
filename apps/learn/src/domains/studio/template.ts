/** 系列範本：這個系列的新卡預設帶什麼。每次「一次套用到整個系列」的欄位都會記進來。 */
import type { CourseFields } from "../../shared.ts";

/** 可以一次套用的欄位（名稱、日期、上台的人是每一張自己的，不在裡面）。 */
export const APPLY_GROUPS = [
  { key: "basics", label: "基本資料", fields: ["cats", "brands", "isPackage"] },
  { key: "when", label: "地點", fields: ["location", "noLocation", "online"] },
  { key: "price", label: "費用", fields: ["price", "priceTba", "diamondFree", "payNote"] },
  { key: "enroll", label: "誰可以報名", fields: ["scope", "minRank", "presidentOk", "inviteOnly", "inviteCode"] },
  { key: "more", label: "其他", fields: ["hosts", "guidance", "reviewGroup", "chapterCovers", "blockPhotos", "showDates"] },
  { key: "status", label: "上架", fields: ["status"] },
] as const;
export const PRICE_FIELDS: ReadonlySet<string> = new Set(["price", "priceTba", "diamondFree", "early"]);
export const APPLY_FIELDS: ReadonlySet<string> = new Set(APPLY_GROUPS.flatMap((g) => [...g.fields]));

/** 存的時候就是新的欄位名稱；搬過來的舊範本由搬資料的程式轉好。 */
export type Template = Partial<CourseFields>;
export const fromTemplate = (t: Template): Partial<CourseFields> => Object.fromEntries(Object.entries(t).filter(([k, v]) => APPLY_FIELDS.has(k) && v !== undefined && k !== "status"));
