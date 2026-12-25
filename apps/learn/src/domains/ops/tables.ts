/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import type { Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  speed_days: { what: "會員感受到的速度：每天每一格幾次", db: "events", backup: { skip: "量測紀錄，留 90 天就清掉" } },
};
