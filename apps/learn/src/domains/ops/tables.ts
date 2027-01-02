/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { stay, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  speed_days: { what: "會員感受到的速度：每天每一格幾次（登入成不成功也記在這裡）", db: "events", backup: { skip: "量測紀錄，留 90 天就清掉" } },
  error_marks: { what: "標示處理過的錯誤", members: { by_id: stay() }, backup: { skip: "錯誤只留 60 天，標示丟了頂多再出現一次" } },
  app_checks: { what: "每一款 App 現在好不好", backup: { skip: "每 5 分鐘重新問一次" } },
  app_outages: { what: "每一款 App 斷過幾次、多久", backup: { skip: "量測紀錄，留 400 天就清掉" } },
  nas_pulse: { what: "NAS 上次同步時回報的現況", backup: { skip: "NAS 十分鐘後會再說一次" } },
  cloud_days: { what: "每天的雲端用量和多花的錢", backup: true },
  file_days: { what: "每天檔案一共多大", db: "events", backup: true },
  backups: { what: "每天的備份有哪幾份檔案", backup: { skip: "檔案旁邊就有一份一樣的清單" } },
  restores: { what: "還原和演練的紀錄", members: { by_id: stay() }, backup: { skip: "只是紀錄，做過什麼操作紀錄裡也有" } },
  moved_left: { what: "搬家時沒有搬過去的資料", backup: true },
  releases: { what: "上線過的版本", backup: { skip: "程式自己會再登記" } },
};
