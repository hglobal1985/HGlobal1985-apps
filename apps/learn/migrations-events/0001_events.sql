-- 行為紀錄（獨立一個資料庫，留約 90 天，可以丟）。各區自己的表用自己的編號範圍加。
CREATE TABLE views (                   -- 打開過哪些頁：每人每天每頁一列
  day TEXT NOT NULL,
  who TEXT NOT NULL,                    -- 會員編號，或 g:訪客代號
  page TEXT NOT NULL,                   -- 頁面種類（course、center、person…）
  target_id TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY (day, who, page, target_id)
) WITHOUT ROWID;
CREATE INDEX views_target ON views(page, target_id, day);
