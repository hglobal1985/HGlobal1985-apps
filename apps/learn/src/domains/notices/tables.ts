/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

const LOG = { skip: "送達紀錄，幾天就清掉" };
export const tables: Tables = {
  notices: { what: "通知", members: { member_id: move("delete") }, backup: true },
  push_devices: { what: "開了手機通知的裝置", members: { member_id: move("delete") }, backup: true },
  mail_prefs: { what: "要不要收信、信裡退訂連結的亂數", members: { member_id: move("delete") }, backup: true },
  monthly_reports: { what: "每月學習報告寄了沒有", members: { member_id: move("delete") }, backup: true },
  todo_reminds: { what: "早上的待辦提醒：上次提醒了哪些", members: { member_id: move("delete") }, backup: { skip: "三天內不重複用的，丟了頂多多提醒一次" } },
  notice_sends: { what: "發送紀錄：誰通知了多少人", members: { by_id: stay() }, backup: true },
  owner_watch: { what: "主動提醒：每一種現在有幾筆、要不要通知", backup: true },
  owner_alerts: { what: "主動提醒：哪幾筆已經講過了", backup: true },
  owner_incidents: { what: "主動提醒：剛發生的失敗累計幾次", backup: { skip: "一天就過期" } },
  day_marks: { what: "一天只做一次的事做過了沒有", backup: { skip: "40 天就清掉" } },
  push_log: { what: "手機通知的送達紀錄（14 天）", db: "events", members: { member_id: stay() }, backup: LOG },
  mail_log: { what: "寄信紀錄（60 天）", db: "events", members: { member_id: stay() }, backup: LOG },
};
