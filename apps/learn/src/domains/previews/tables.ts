/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import type { Tables } from "../../kernel/tables.ts";

const FIND = { what: "文件裡寫過哪些字（搜尋用的索引）", backup: { skip: "可以從每一頁的字重新整理出來（find.ts）" } } as const;

export const tables: Tables = {
  previews: { what: "每一份檔案的封面和文字做好了沒有", backup: true },
  preview_pages: { what: "文件每一頁的字", backup: true },
  preview_pics: { what: "文件的哪一頁有哪幾張圖", backup: true },
  pic_texts: { what: "文件插圖上的字（AI 讀的）", backup: true },
  preview_find: FIND,
  preview_find_data: FIND,
  preview_find_idx: FIND,
  preview_find_docsize: FIND,
  preview_find_config: FIND,
};
