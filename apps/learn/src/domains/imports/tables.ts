/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  syncs: { what: "設好的匯入：哪一份播放清單、雲端資料夾、網頁，放進哪一張卡", members: { by_id: stay() }, backup: true },
  sync_items: { what: "每張卡匯入過哪些（刪掉的不會再加回來）", backup: true },
  dups: { what: "重複的影片：等決定、決定過的", members: { by_id: stay() }, backup: true },
};
