/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { move, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  member_devices: { what: "會員用過哪些裝置", members: { member_id: move("delete") }, backup: true },
  invite_clicks: { what: "邀請連結被點了幾次", members: { by_id: move("delete") }, backup: true },
};
