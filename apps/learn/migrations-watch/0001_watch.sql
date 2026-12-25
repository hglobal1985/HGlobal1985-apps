-- 看課進度與學習時數（獨立一個資料庫：寫入很多，不和課程、報名擠在一起）。整個資料庫都不能丟，每週備份。
-- who＝會員編號；play_id＝播放編號（同一支影片放在好幾門課共用一份進度）。
CREATE TABLE watch (
  member_id TEXT NOT NULL,
  play_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,              -- 最近一次是從哪一筆教材看的
  course_id TEXT NOT NULL,
  cells TEXT NOT NULL DEFAULT '',       -- 整支分成 100 格，看過的是 1（25 個十六進位字）；同一格只算一次
  pct INTEGER NOT NULL DEFAULT 0,       -- 看過幾格
  pos_sec REAL,                         -- 上次停在哪裡
  seconds INTEGER NOT NULL DEFAULT 0,   -- 實際算進學習時數的秒數
  done_at TEXT,                         -- 看完的時間（後台設定的百分比）
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY (member_id, play_id)
) WITHOUT ROWID;
CREATE INDEX watch_last ON watch(member_id, last_at);
CREATE INDEX watch_course ON watch(course_id, member_id);
CREATE TABLE watch_days (              -- 每天學習幾秒（連續天數、排行榜）
  day TEXT NOT NULL,                    -- 台灣日期
  member_id TEXT NOT NULL,
  unit_id TEXT NOT NULL DEFAULT '',     -- 當天所屬的中心（算中心排行）
  seconds INTEGER NOT NULL DEFAULT 0,
  lessons INTEGER NOT NULL DEFAULT 0,   -- 當天看完幾堂
  PRIMARY KEY (day, member_id)
) WITHOUT ROWID;
CREATE INDEX watch_days_member ON watch_days(member_id, day);
CREATE TABLE learn_totals (            -- 每個人的總計（改每日紀錄時同一個 batch 一起改）
  member_id TEXT PRIMARY KEY,
  seconds INTEGER NOT NULL DEFAULT 0,
  lessons INTEGER NOT NULL DEFAULT 0,
  days INTEGER NOT NULL DEFAULT 0,      -- 有學習的天數
  streak INTEGER NOT NULL DEFAULT 0,    -- 目前連續幾天
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_day TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
CREATE TABLE course_state (            -- 這個人和這門課：打開過、開始學、從「學習中」拿掉
  member_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  opened_at TEXT,
  started_at TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_id, course_id)
) WITHOUT ROWID;
CREATE INDEX course_state_opened ON course_state(member_id, opened_at);
CREATE TABLE merge_rows (              -- 兩個帳號合併時的留底（和 hg-learn 的一樣）
  id INTEGER PRIMARY KEY,
  merge_key TEXT NOT NULL,
  tbl TEXT NOT NULL,
  col TEXT NOT NULL,
  moved INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX merge_rows_key ON merge_rows(merge_key, tbl, col);
CREATE INDEX merge_rows_at ON merge_rows(at);
