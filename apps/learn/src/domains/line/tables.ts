/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  line_binds: { what: "會員綁定的 LINE", members: { member_id: move("delete") }, backup: true },
};
