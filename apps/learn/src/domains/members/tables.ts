/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { move, stay, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  follow: { what: "會員中心的事處理到第幾號", backup: { skip: "倒回去會把已經發過的通知再發一次" } },
  away: { what: "刪除帳號、還在可以回來的期限內的人", members: { member_id: move("delete") }, backup: true },
  member_devices: { what: "會員用過哪些裝置", members: { member_id: move("delete") }, both: { first_at: "MIN(t.first_at, f.first_at)", last_at: "MAX(t.last_at, f.last_at)" }, backup: true },
  couple_skips: { what: "按過「不是夫妻」「單身」的名字", members: { by_id: stay() }, backup: true },
  member_picks: { what: "個人頁上主推的清單和課程", members: { member_id: move("delete") }, backup: true },
  am_cards: { what: "會員自己上傳的 Am-Card 行動條碼", members: { member_id: move("delete") }, backup: true },
  invite_clicks: { what: "邀請連結被點了幾次", members: { by_id: move("delete") }, backup: true },
};
