/** 這一頁的資料從哪裡來。 */
export const COST = "/admin/cost";
/** 12月25日（同一期不用寫年）。 */
export const short = (day: string): string => `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日`;
