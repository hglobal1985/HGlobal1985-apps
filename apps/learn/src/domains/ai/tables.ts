/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, drop, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  ai_usage: { what: "全站每天用掉多少 AI 額度", backup: true },
  ai_job_days: { what: "每天的 AI 額度是哪一項工作用掉的", backup: { skip: "只給後台看的計數" } },
  ai_tries: { what: "同一件 AI 工作失敗幾次", backup: { skip: "幾天內的計數" } },
  ai_spend: { what: "Claude 每個月花多少", backup: true },
  ai_grants: { what: "看過金額同意付費的那幾次", members: { by_id: stay() }, backup: true },
  ai_grant_items: { what: "那一次同意包含哪些檔案", backup: true },
  ai_speech: { what: "哪一段聲音轉過了、文字在哪裡", backup: true },
  ai_uses: { what: "會員今天用了幾次 AI", members: { member_id: drop("delete") }, backup: { skip: "只看今天的計數" } },
  ai_gifts: { what: "另外送的問 AI 次數：好問題獎勵、扭蛋連點、扭蛋排行榜前三名", members: { member_id: drop("delete") }, backup: true },
  ai_extras: { what: "單獨多給某一位的 AI 次數", members: { member_id: move("delete"), by_id: stay() }, backup: true },
};
