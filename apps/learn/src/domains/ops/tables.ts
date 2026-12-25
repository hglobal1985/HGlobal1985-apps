/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { stay, type Tables } from "../../kernel/tables.ts";

export const tables: Tables = {
  speed_days: { what: "會員感受到的速度：每天每一格幾次", db: "events", backup: { skip: "量測紀錄，留 90 天就清掉" } },
  error_marks: { what: "標示處理過的錯誤", members: { by_id: stay() }, backup: { skip: "錯誤只留 60 天，標示丟了頂多再出現一次" } },
  app_checks: { what: "每一款 App 現在好不好", backup: { skip: "每 5 分鐘重新問一次" } },
  cloud_days: { what: "每天的雲端用量和多花的錢", backup: true },
  releases: { what: "上線過的版本", backup: { skip: "程式自己會再登記" } },
};
