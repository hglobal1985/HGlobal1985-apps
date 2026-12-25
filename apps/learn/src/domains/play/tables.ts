/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  watch: { what: "每支影片看到哪裡、看過哪幾格", db: "watch", members: { member_id: move("delete") }, backup: true },
  watch_days: { what: "每天學習幾秒", db: "watch", members: { member_id: move("delete") }, backup: true },
  learn_totals: { what: "每個人的學習總計", db: "watch", members: { member_id: move("delete") }, backup: true },
  course_state: { what: "每門課打開過、開始學", db: "watch", members: { member_id: move("delete") }, backup: true },
};
