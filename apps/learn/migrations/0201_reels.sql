-- 短影音：分享卡用的畫面、很早以前的分享代碼（負責：2 看）

CREATE TABLE reel_frames (             -- 分享短影音時，LINE 卡片上那一格畫面：同一支同一個開始秒數只抓一次
  lesson_id TEXT NOT NULL,
  start INTEGER NOT NULL,
  sec REAL NOT NULL,                    -- 抓的是第幾秒
  src TEXT NOT NULL,                    -- 哪支影片（youtube:編號）；換了影片就重抓
  state TEXT NOT NULL,                  -- work 正在抓／ok／fail
  image_key TEXT,
  at INTEGER NOT NULL,                  -- 毫秒
  PRIMARY KEY (lesson_id, start)
) WITHOUT ROWID;
CREATE INDEX reel_frames_at ON reel_frames(at);

CREATE TABLE reel_codes (              -- 以前的分享網址 /reel/代碼（只讀，不再新增）
  code TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  start INTEGER NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;
