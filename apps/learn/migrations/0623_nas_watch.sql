-- NAS 一次不見太多影片時先不下架，等管理員確認（杜杜龍 2027-01-02）。只會有一列。只新增，舊的程式照常能跑。
CREATE TABLE nas_watch (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  n INTEGER NOT NULL,                  -- 不見幾支
  total INTEGER NOT NULL,              -- 原本登記幾支
  at TEXT NOT NULL,                    -- NAS 最後一次說的時間
  ok_n INTEGER NOT NULL DEFAULT 0,     -- 管理員同意最多下架幾支
  ok_at TEXT,
  ok_by TEXT
);
