/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  blobs: { what: "檔案（同一份內容只存一份）", members: { by_id: stay() }, files: ["thumb_key"], backup: true },
  uploads: { what: "上傳到一半的、剛傳完的檔案", members: { member_id: move("delete") }, backup: { skip: "七天就清掉" } },
  upload_parts: { what: "分段上傳傳到第幾段", backup: { skip: "傳完就清掉" } },
};
