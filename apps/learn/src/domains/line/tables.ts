/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。line_id 是 LINE 給的編號，不是會員編號。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  line_binds: { what: "會員綁定的 LINE", members: { member_id: move("delete") }, backup: true },
  line_left: { what: "解除過的綁定（不會自動綁回去）", members: { member_id: move("delete"), by_id: stay() }, backup: true },
  line_friends: { what: "這個 LINE 是不是官方帳號的好友", backup: { skip: "再問一次 LINE 就有" } },
  line_codes: { what: "LINE 綁定連結的代碼", backup: { skip: "九十天就清掉，再傳一次就有新的" } },
  line_events: { what: "LINE 送來過的事（同一件只做一次）", backup: { skip: "只是用來擋重複，三天就清掉" } },
  line_inbox: { what: "LINE 傳來的東西（存好為止）", backup: true },
  line_undos: { what: "LINE 存檔、上架可以收回的紀錄", members: { member_id: move("delete") }, backup: true },
  line_offers: { what: "LINE 卡片上的「上架」", members: { member_id: move("delete") }, units: { unit_id: "" }, backup: true },
  line_editors: { what: "LINE 小編專區：正在等他傳照片", members: { member_id: move("delete") }, units: { unit_id: "" }, backup: { skip: "半小時就過期" } },
  line_menu: { what: "LINE 下方選單現在的狀態", backup: true },
};
