/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { move, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  // 「陪伴夥伴」2026-12-28 拿掉了（X-034）：下面兩張沒有人讀寫，資料等杜杜龍說要刪才刪。
  companions: { what: "（已停用）陪伴夥伴的同意紀錄", members: { member_id: move("delete"), mate_id: move("delete") }, backup: true },
  flowers: { what: "（已停用）送花紀錄", members: { to_id: move("delete"), from_id: move("delete") }, backup: true },
};
