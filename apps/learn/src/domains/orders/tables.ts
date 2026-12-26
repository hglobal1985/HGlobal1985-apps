/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, drop, move, stay } from "../../kernel/tables.ts";

/** 一個帳號已經可以上課、另一個還在審核：合併以後照可以上課的那一筆（"ok" 排在 "pending" 前面）。 */
const opened = { state: "MIN(t.state, f.state)", order_id: "CASE WHEN f.state < t.state THEN f.order_id ELSE t.order_id END", at: "CASE WHEN f.state < t.state THEN f.at ELSE t.at END", hidden: "MIN(t.hidden, f.hidden)" };
/** 拆回來：可以上課是另一個帳號帶來的，就回到原本的樣子（合併以後他自己通過的不動）。 */
const back = Object.fromEntries(["state", "order_id", "at"].map((k) => [k, `CASE WHEN t.order_id IS f.order_id THEN o.${k} ELSE t.${k} END`]));
export const tables: Tables = {
  enrollments: { what: "這個人能不能上這門課（審核中／可以上課）", members: { member_id: move("delete") }, both: opened, apart: back, backup: true },
  orders: { what: "報名紀錄：誰、哪一門、怎麼來的、誰審的", members: { member_id: move("delete"), by_id: stay("blank") }, units: { unit_id: "" }, backup: true },
  order_events: { what: "審核紀錄", members: { by_id: stay("blank") }, backup: true },
  reviewer_rules: { what: "誰固定負責審哪些人的報名", members: { member_id: drop("delete"), target_id: move("delete", "kind = 'team'"), by_id: stay() }, units: { target_id: "kind = 'center'" }, backup: true },
  helper_invites: { what: "邀請當這一堂幫手的網址（24 小時）", members: { by_id: stay(), used_by: stay("blank") }, backup: { skip: "一天就過期" } },
  code_tries: { what: "邀請碼打錯幾次", members: { member_id: drop("delete") }, backup: { skip: "十分鐘就沒用了" } },
};
