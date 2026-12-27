/**
 * 後台「批次修改」會員資料：哪些欄位可以一次改很多位、一次最多幾位、會員中心和畫面說話的格式。
 * 怎麼檢查、怎麼寫進去和改一位時是同一套（apps/id/src/members/save.ts），這裡只管「哪幾欄適合」。
 */
import type { EditValue, FormField, Identity, Named } from "./id-api.ts";

/**
 * most＝一次最多選幾位；at＝一段送幾位（一段一起成功或一起失敗，中途斷掉可以接著做）。
 * 這兩個是照資料庫一次寫得完的量定的，不是門檻，所以不放後台。
 */
export const BULK = { most: 500, at: 40 } as const;

/** 適合很多位一起改的。名字、編號、夫妻、電話、生日、信箱每個人都不一樣或是私密的，不在裡面。 */
const CAN = new Set(["education_system", "education_center", "rank", "join_date", "upline_platinum", "upline_diamond", "after_meeting_group", "upline_crown_ambassador", "referrer", "job_title", "country"]);
/** 後台自己加的欄位：這幾種填法可以（長文、信箱、電話、網址通常每個人不同）。 */
const OWN = new Set(["text", "tags", "select", "date", "country"]);
type Kind = Pick<FormField, "key" | "group" | "type">;
export const canBulk = (f: Kind): boolean => CAN.has(f.key) || (f.group === "custom" && OWN.has(f.type));
/** 這幾欄不能清空：沒有的話選「無」或「不知道」，資料才不會變成沒填完。 */
const KEEP = new Set(["education_system", "education_center", "rank", "country"]);
export const canClear = (f: Kind): boolean => canBulk(f) && !KEEP.has(f.key);

/** 要改成什麼。沒有帶的欄位不動；null＝清空。 */
export type BulkSet = { identity?: Identity; fields: Record<string, EditValue> };
/** 同一個原因的幾位（名字最多列 30 位，n 是全部）。 */
export type BulkWhy = { why: string; n: number; people: Named[] };
/** 還沒寫進去，先看會變成怎樣。batch＝這一批的批號，接著存的時候帶著。 */
export type BulkPlan = {
  batch: string; /** 選了幾位。 */ total: number; /** 真的會改的。 */ ids: string[];
  /** 每一欄會改到幾位。 */ fields: { key: string; label: string; n: number }[];
  /** 整位都不會改的。 */ skip: BulkWhy[];
  /** 會改，但是其中一欄放不上去的。 */ part: (BulkWhy & { label: string })[];
  /** 會跟著一起變的（配偶的獎銜、跟著中心換的系統…）。 */ also: BulkWhy[];
};
/** 存好一段。done＝這一段裡已經改好的（重送時，上次改好的也算）。 */
export type BulkDone = { batch: string; done: string[]; skip: BulkWhy[]; members: string[] };
/** 「全選這次篩選出來的」：伺服器照同一份篩選條件找出來的編號。 */
export type BulkPick = { ids: string[] };
