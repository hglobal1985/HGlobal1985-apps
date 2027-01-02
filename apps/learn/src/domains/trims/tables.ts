/** 這一區負責寫的資料表（kernel/tables.ts）。 */
import { type Tables, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  trims: { what: "影片的開頭、結尾要切在哪裡：AI 的草稿和最後的決定", members: { by_id: stay() }, backup: true },
};
