/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  asks: { what: "大家問 AI 的問題和回答", members: { member_id: move("delete") }, backup: true },
  ask_starts: { what: "問 AI 某某的建議問題", backup: true },
  lesson_cards: { what: "每一段影片的重點卡和小測驗", members: { by_id: stay(), edit_id: stay() }, backup: true },
};
