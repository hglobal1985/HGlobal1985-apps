/** 這一區負責寫的資料表（kernel/tables.ts）。直接放進來的檔案和資料夾在雲端檔案那一區（locker_files、locker_folders，主人寫 depot）。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  depot_files: { what: "課程檔案下載：放在哪個資料夾、備註、看過和下載幾次", backup: true },
  depot_tags: { what: "課程檔案下載的標籤：永久編號、短網址、圖示", files: ["logo_key", "bg_key"], backup: true },
  depot_file_tags: { what: "課程檔案下載：另外貼上去的標籤", backup: true },
  depot_versions: { what: "課程檔案下載：換過內容的檔案，以前的版本", members: { by_id: move("blank") }, files: ["file_key"], backup: true },
  depot_asks: { what: "申請新標籤", members: { member_id: move("delete"), by_id: stay() }, backup: true },
  depot_fine: { what: "課程檔案下載：看過、不是重複的那幾組檔案", members: { by_id: stay() }, backup: true },
  nas_trash: { what: "在行動大學刪掉、NAS 要放在「垃圾桶」的微信影片", backup: true },
  nas_edits: { what: "在行動大學改過、還沒寫回 NAS 的微信影片", backup: true },
  nas_watch: { what: "NAS 一次不見太多影片：等管理員確認", members: { ok_by: stay() }, backup: { skip: "NAS 十分鐘後會再說一次" } },
  depot_old: { what: "以前檔案庫的編號，現在是哪一筆教材的檔案", backup: true },
};
