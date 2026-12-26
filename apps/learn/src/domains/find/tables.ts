/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import type { Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  search_words: { what: "搜尋關聯詞（意思一樣的一組一組）", backup: true },
  search_log: { what: "大家在找什麼（每天每個詞幾次，不記是誰）", backup: true },
  search_vecs: { what: "照意思找用的數字", backup: { skip: "少了會自己重做，兩輪就好" } },
};
