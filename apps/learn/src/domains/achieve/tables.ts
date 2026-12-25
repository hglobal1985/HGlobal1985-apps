/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  badges: { what: "徽章和條件", backup: true },
  member_badges: { what: "誰拿到哪些徽章", members: { member_id: move("delete") }, backup: true },
  feature_uses: { what: "用過哪些功能（徽章用）", members: { member_id: move("delete") }, backup: true },
  grove_months: { what: "各中心每個月種的樹（學習時數加總）", backup: true },
  day_done: { what: "每天澆水簽到、三件小事做到的紀錄", members: { member_id: move("delete") }, backup: true },
};
