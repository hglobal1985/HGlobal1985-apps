-- 短影音：誰看了什麼（推薦用）、每天的成效（負責：2 看）。reel＝教材編號，開場短影音是 clip:編號。

CREATE TABLE reel_me (                 -- 這位會員看過哪些短影音：每人每支一列，180 天沒再看到就清掉
  member_id TEXT NOT NULL,
  reel TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,         -- 出現過幾次
  views INTEGER NOT NULL DEFAULT 0,     -- 播滿 3 秒幾次
  sec REAL NOT NULL DEFAULT 0,          -- 看最久的那一次幾秒
  opened INTEGER NOT NULL DEFAULT 0,    -- 按過幾次看完整版
  at TEXT NOT NULL,                     -- 最近一次
  PRIMARY KEY (member_id, reel)
) WITHOUT ROWID;
CREATE INDEX reel_me_at ON reel_me(member_id, at);
CREATE INDEX reel_me_old ON reel_me(at);

CREATE TABLE reel_days (               -- 短影音成效：每天、每支、每一種身分。不記是誰，永久保留
  day TEXT NOT NULL,                    -- 台灣日期
  reel TEXT NOT NULL,
  who TEXT NOT NULL,                    -- partner、consumer、outsider、guest；super＝超級管理員自己滑的，成效平常不算
  shows INTEGER NOT NULL DEFAULT 0,     -- 滑到幾次
  skips INTEGER NOT NULL DEFAULT 0,     -- 不到 3 秒就滑走
  s10 INTEGER NOT NULL DEFAULT 0,       -- 看超過 10 秒，沒看完
  s30 INTEGER NOT NULL DEFAULT 0,       -- 看超過 30 秒，沒看完
  fulls INTEGER NOT NULL DEFAULT 0,     -- 看完一整段
  agains INTEGER NOT NULL DEFAULT 0,    -- 看兩輪以上
  secs REAL NOT NULL DEFAULT 0,
  opens INTEGER NOT NULL DEFAULT 0,     -- 按看完整版
  likes INTEGER NOT NULL DEFAULT 0,     -- 按讚（收回會扣掉）
  views INTEGER NOT NULL DEFAULT 0,     -- 播滿 3 秒
  PRIMARY KEY (day, reel, who)
) WITHOUT ROWID;
CREATE INDEX reel_days_reel ON reel_days(reel, day);

CREATE TABLE reel_hours (              -- 幾點最多人看
  day TEXT NOT NULL,
  hour INTEGER NOT NULL,
  who TEXT NOT NULL,
  shows INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, hour, who)
) WITHOUT ROWID;

CREATE TABLE reel_starts (             -- 幾秒開始播：每天、每支、哪一種裝置、是不是剛打開的第一支
  day TEXT NOT NULL,
  reel TEXT NOT NULL,
  plat TEXT NOT NULL,                   -- iphone、ipad、android、other
  first INTEGER NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  secs REAL NOT NULL DEFAULT 0,
  b1 INTEGER NOT NULL DEFAULT 0,        -- 1 秒內、2 秒內、4 秒內、8 秒內（不重疊）
  b2 INTEGER NOT NULL DEFAULT 0,
  b4 INTEGER NOT NULL DEFAULT 0,
  b8 INTEGER NOT NULL DEFAULT 0,
  fails INTEGER NOT NULL DEFAULT 0,     -- 等超過 3 秒沒等到就滑走，或影片壞掉
  PRIMARY KEY (day, reel, plat, first)
) WITHOUT ROWID;

CREATE TABLE reel_tries (              -- 分享網址的密碼猜錯幾次（net＝網路位置的比對碼，看不出是誰）
  net TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL DEFAULT 0,        -- 毫秒
  until INTEGER NOT NULL DEFAULT 0      -- 暫停到什麼時候（毫秒）
) WITHOUT ROWID;
