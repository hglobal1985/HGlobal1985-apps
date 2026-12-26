/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move } from "../../kernel/tables.ts";

export const tables: Tables = {
  recipes: { what: "食譜", members: { by_id: move("blank") }, backup: true },
  recipe_kinds: { what: "食譜分類", backup: true },
};
