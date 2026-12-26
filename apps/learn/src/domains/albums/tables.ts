/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  photos: { what: "中心、食譜、課程區塊的照片", members: { by_id: stay("blank") }, units: { target_id: "kind = 'center'" }, files: ["file_key", "video_key"], backup: true },
  image_texts: { what: "圖上的字、活動日期、是什麼場面", backup: true },
};
