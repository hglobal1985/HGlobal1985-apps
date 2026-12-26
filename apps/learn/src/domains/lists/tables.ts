/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  lists: { what: "我的最愛的清單", members: { member_id: move("delete") }, backup: true },
  list_items: { what: "清單裡的內容", backup: true },
  list_visitors: { what: "清單有幾個不同的人看過（只有代號）", backup: { skip: "只用來數人數，總數存在 lists" } },
  list_days: { what: "清單每天的點閱和來源", backup: true },
  list_links: { what: "舊網站分享出去的、和改過名稱以前的清單網址", backup: true },
  list_backdrops: { what: "清單封面的底圖", members: { by_id: stay("blank") }, files: ["pic_key"], backup: true },
};
