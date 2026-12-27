/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import type { Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  plain_avatars: { what: "哪些大頭照是 Google 自動產生的", backup: { skip: "少了會自己重看一次" } },
};
