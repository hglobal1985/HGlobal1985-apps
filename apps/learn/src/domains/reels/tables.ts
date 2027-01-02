/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  reel_films: { what: "NAS 上的微信影片：管理員選的短影音分類", members: { by_id: stay() }, backup: true },
  reel_frames: { what: "短影音分享卡的畫面", files: ["image_key"], backup: true },
  reel_codes: { what: "很早以前的短影音分享代碼", backup: true },
  reel_me: { what: "會員看過哪些短影音（推薦用）", db: "events", members: { member_id: move("delete") }, backup: { skip: "少了只是推薦重新學，內容不會少" } },
  reel_days: { what: "短影音成效：每天每支的次數", db: "events", backup: true },
  reel_hours: { what: "短影音成效：幾點最多人看", db: "events", backup: true },
  reel_starts: { what: "短影音成效：幾秒開始播", db: "events", backup: true },
  reel_smooth: { what: "短影音順不順：每一版等多久", db: "events", backup: true },
  reel_tries: { what: "分享密碼、檔案的分享編號猜錯幾次", db: "events", backup: { skip: "十分鐘就過期" } },
};
