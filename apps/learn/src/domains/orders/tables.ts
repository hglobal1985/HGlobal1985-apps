/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, drop, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  enrollments: { what: "這個人能不能上這門課（審核中／可以上課）", members: { member_id: move("delete") }, backup: true },
  orders: { what: "報名紀錄：誰、哪一門、怎麼來的、誰審的", members: { member_id: move("delete"), by_id: stay("blank") }, backup: true },
  order_events: { what: "審核紀錄", members: { by_id: stay("blank") }, backup: true },
  reviewer_rules: { what: "誰固定負責審哪些人的報名", members: { member_id: drop("delete"), by_id: stay() }, backup: true },
  helper_invites: { what: "邀請當這一堂幫手的網址（24 小時）", members: { by_id: stay(), used_by: stay("blank") }, backup: { skip: "一天就過期" } },
  code_tries: { what: "邀請碼打錯幾次", members: { member_id: drop("delete") }, backup: { skip: "十分鐘就沒用了" } },
};
