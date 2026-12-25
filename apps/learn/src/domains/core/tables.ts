import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  versions: { what: "版本號", backup: { skip: "只是快取用的號碼，還原後從 0 開始也可以" } },
  settings: { what: "後台設定", members: { by_id: stay() }, backup: true },
  sessions: { what: "登入的抄本（正本在會員中心）", members: { member_id: move("delete") }, backup: true },
  audit: { what: "操作紀錄", members: { by_id: stay() }, backup: true },
  undo: { what: "可以復原的動作（十分鐘）", members: { by_id: stay("delete") }, backup: { skip: "十分鐘就過期" } },
  jobs: { what: "背景工作", backup: { skip: "做完就沒用；還原時重做反而會重複通知" } },
  crons: { what: "排程紀錄", backup: { skip: "只是維運紀錄" } },
  errors: { what: "錯誤紀錄", backup: { skip: "只是維運紀錄" } },
  merge_rows: { what: "合併帳號的留底（三十天）", backup: { skip: "三十天就清掉" } },
};
