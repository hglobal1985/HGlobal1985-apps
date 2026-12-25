-- 儲存空間（負責：3 後台）：每天半夜把檔案桶從頭到尾數一次，一天一筆。
CREATE TABLE file_days (
  day TEXT PRIMARY KEY,                  -- 台灣日期
  at TEXT NOT NULL,                      -- 幾點數的
  bytes INTEGER NOT NULL,
  files INTEGER NOT NULL,
  info_json TEXT NOT NULL DEFAULT '{}'   -- 各類、各中心、最大的檔案（domains/ops/storage.ts 的 Info）；只留最新那一天的
) WITHOUT ROWID;
