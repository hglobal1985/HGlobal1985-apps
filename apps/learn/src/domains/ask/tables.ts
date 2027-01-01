/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, drop, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  asks: { what: "大家問 AI 的問題和回答", members: { member_id: move("delete") }, backup: true },
  ask_starts: { what: "以前的建議問題（0418 搬到 ask_qs，不再使用）", backup: true },
  ask_qs: { what: "問 AI 某某的題目", members: { edit_id: stay() }, backup: true },
  ask_made: { what: "AI 出題做到哪裡", backup: true },
  ask_bank: { what: "問答庫：一樣的問題用存好的答案", members: { add_by: stay(), first_id: stay(), edit_id: stay() }, backup: true },
  ask_votes: { what: "AI 的回答有沒有幫助", members: { member_id: drop("delete") }, backup: true },
  ask_keeps: { what: "我收藏的 AI 回答", members: { member_id: move("delete") }, backup: true },
  ask_pins: { what: "「問 AI」名單裡我釘選的人", members: { member_id: move("delete") }, backup: true },
  ask_taps: { what: "扭蛋連點送次數：這一輪點到哪裡、今天送了幾次", members: { member_id: drop("delete") }, backup: { skip: "只看今天的計數；送出去的次數在 ai_gifts" } },
  ask_tap_weeks: { what: "扭蛋連點排行榜：每個人每一週點了幾下", members: { member_id: drop("delete") }, backup: true },
  ask_tap_off: { what: "扭蛋排行榜：以前選不上榜的人（2027-01-02 拿掉這個開關，不再使用）", members: { member_id: drop("delete") }, backup: true },
  ask_tap_prizes: { what: "扭蛋排行榜：每週前三名送了幾次問 AI", members: { member_id: drop("delete") }, backup: true },
  lesson_cards: { what: "每一段影片的重點卡和小測驗", members: { by_id: stay(), edit_id: stay() }, backup: true },
};
