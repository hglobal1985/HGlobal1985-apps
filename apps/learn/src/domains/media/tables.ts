import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  images: { what: "上傳過的圖（同一張只存一份）", members: { by_id: stay() }, backup: { skip: "只是比對用的指紋，沒有也只會多存一份" } },
  file_trash: { what: "圖片和檔案的回收桶（30 天）", members: { by_id: stay() }, backup: true },
  big_pics: { what: "可以再壓小的舊圖（每天半夜重新數）", backup: { skip: "每天會重新數一次" } },
  loose_files: { what: "沒有人在用的檔案（每天半夜重新數）", backup: { skip: "每天會重新數一次" } },
  thumb_use: { what: "每個月新做幾張縮圖", backup: { skip: "只是這個月的計數" } },
  download_tickets: { what: "一次性的下載連結", members: { member_id: stay("delete") }, backup: { skip: "幾分鐘就過期" } },
  downloads: { what: "誰下載了什麼", members: { member_id: move("delete") }, backup: true },
  cover_picks: { what: "AI 幫影片挑的封面", backup: true },
  frames: { what: "編輯的人指定的那一格畫面：抓好了沒（兩週後清掉）", files: ["file_key"], backup: { skip: "再選一次就會重新抓" } },
  drive_files: { what: "Google 雲端的檔案多大（問過的記住，不重複問）", backup: { skip: "重新問一次就有" } },
  clips: { what: "開場短影音", members: { by_id: stay() }, files: ["file_key", "cover_key"], backup: true },
};
