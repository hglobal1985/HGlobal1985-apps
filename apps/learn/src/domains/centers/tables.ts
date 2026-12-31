/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  center_info: { what: "中心的地址、停車、另外顯示的名字", members: { by_id: stay("blank") }, units: { unit_id: "" }, backup: true },
  parking_lists: { what: "好幾個中心共用的停車場", backup: true },
  center_schedules: { what: "每月課表", members: { by_id: stay("blank") }, units: { unit_id: "" }, files: ["pic_key"], backup: true },
  center_files: { what: "中心自己的附件（不用開課）", members: { by_id: stay("blank") }, units: { unit_id: "" }, files: ["file_key"], backup: true },
  center_albums: { what: "中心相簿裡開的一本一本相簿", members: { by_id: stay("blank") }, units: { unit_id: "" }, backup: true },
  art_shapes: { what: "系列、課程的海報是直的還是橫的", backup: true },
};
