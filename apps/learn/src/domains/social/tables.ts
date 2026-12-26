/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  likes: { what: "讚（每種內容共用）", members: { member_id: move("delete") }, backup: true },
  counts: { what: "加起來的數字：讚、留言、分享、點閱", backup: true },
  comments: { what: "留言（每種內容共用）", members: { member_id: move("delete"), hidden_by: stay(), pinned_by: stay() }, backup: true },
  comment_reports: { what: "檢舉留言", members: { member_id: move("delete") }, backup: true },
  comment_blocks: { what: "封鎖誰的留言", members: { member_id: move("delete"), blocked_id: move("delete") }, backup: true },
  follows: { what: "訂閱", members: { member_id: move("delete"), target_id: move("delete", "kind = 'channel'") }, units: { target_id: "kind = 'center'" }, backup: true },
};
