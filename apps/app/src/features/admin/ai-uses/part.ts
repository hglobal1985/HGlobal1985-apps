import type { AiUse } from "@shared/ai.ts";

/** 這一頁的資料從哪裡來。 */
export const AI_USES_AT = "/admin/ai/uses";
/** 欄位、膠囊用的短名稱。 */
export const SHORT: Record<AiUse, string> = { askCourse: "問這堂課", askPerson: "問 AI 講師", cards: "重點卡和測驗", transcribe: "轉逐字稿" };
/** 0＝不能用。 */
export const say = (unit: string) => (n: number): string => (n ? `${n} ${unit}` : "不能用");
