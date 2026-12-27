/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  file_moves: { what: "把 Google 雲端的原始檔案搬進來：試了幾次、搬不動的原因", backup: true },
  course_edits: { what: "每一次發布改了什麼（復原、看舊版本、恢復）", members: { by_id: stay() }, backup: true },
};
