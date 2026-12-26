/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { move, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  companions: { what: "陪伴夥伴：誰同意讓誰看到自己學到哪裡", members: { member_id: move("delete"), mate_id: move("delete") }, backup: true },
  flowers: { what: "送花鼓勵", members: { to_id: move("delete"), from_id: move("delete") }, backup: true },
};
