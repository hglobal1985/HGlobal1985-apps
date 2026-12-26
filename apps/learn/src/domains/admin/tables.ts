/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  setting_log: { what: "後台設定改過哪些（可以還原到那一版）", members: { by_id: stay() }, backup: true },
  todo_seen: { what: "「今天」裡按過「確認沒問題」「略過」的事", members: { by_id: stay() }, backup: { skip: "丟了頂多再問一次" } },
  page_uses: { what: "每個人常用的後台頁", members: { member_id: move("delete") }, backup: { skip: "丟了頂多排序變回預設，用幾次就又記得了" } },
};
