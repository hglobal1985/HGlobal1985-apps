/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  views: { what: "每人每天打開過哪些頁（留 90 天）", db: "events", members: { who: move("delete") }, backup: { skip: "行為紀錄，90 天就清掉" } },
};
