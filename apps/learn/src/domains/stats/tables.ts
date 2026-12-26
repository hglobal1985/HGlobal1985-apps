/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  views: { what: "每人每天打開過哪些頁（有來的那一天留 400 天，其他頁留 90 天）", db: "events", members: { who: move("delete") }, backup: { skip: "行為紀錄，過期就清掉；每天的人數另外存在 stat_days" } },
  visits: { what: "打開網站幾次：幾點、哪一種裝置、從哪裡來", db: "events", backup: true },
  stat_days: { what: "全站統計每天的數字", db: "events", backup: true },
  first_days: { what: "每位會員第一次打開行動大學的日子", db: "events", members: { member_id: move("delete") }, both: { day: "MIN(t.day, f.day)" }, backup: true },
  own_devices: { what: "不算進統計的那幾台裝置", db: "events", backup: true },
};
