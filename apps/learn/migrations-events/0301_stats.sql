-- 全站統計（負責：3 後台）。

-- 「誰打開過哪些頁」多記兩件事：那天最後用的裝置、是不是杜杜龍自己（統計平常不算）。
-- page＝open 是「這天有來」，留 400 天（和去年比、每週學習報告用）；其他頁留 90 天。
ALTER TABLE views ADD COLUMN device TEXT NOT NULL DEFAULT '';
ALTER TABLE views ADD COLUMN self INTEGER NOT NULL DEFAULT 0;

CREATE TABLE visits (                  -- 打開網站幾次：幾點、哪一種裝置、從哪裡來。不記是誰，永久保留
  day TEXT NOT NULL,                    -- 台灣日期
  hour INTEGER NOT NULL,
  device TEXT NOT NULL,                 -- iphone、android、ipad、tablet、computer
  src TEXT NOT NULL,                    -- line、google…；空白＝直接打開
  country TEXT NOT NULL,                -- 國家代碼
  self INTEGER NOT NULL,                -- 1＝杜杜龍自己
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, hour, device, src, country, self)
) WITHOUT ROWID;

CREATE TABLE stat_days (               -- 每天的數字，凌晨算前一天的，永久保留。day 空白＝到現在一共
  k TEXT NOT NULL,                      -- members、guests、visits、views、secs、done、joined、orders、likes…
  day TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (k, day)
) WITHOUT ROWID;

CREATE TABLE first_days (              -- 每位會員第一次打開行動大學是哪一天（「新來的會員」）
  member_id TEXT PRIMARY KEY,
  day TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX first_days_day ON first_days(day);

CREATE TABLE own_devices (             -- 杜杜龍自己的裝置：沒登入、無痕模式打開也認得出來。裝置特徵和網路位置兩個都對才算
  fp TEXT NOT NULL,                     -- 裝置特徵（螢幕大小、系統；同一款都一樣）
  net TEXT NOT NULL,                    -- 網路位置的比對碼（不存原始位址）
  label TEXT NOT NULL DEFAULT '',
  fixed INTEGER NOT NULL DEFAULT 0,     -- 1＝他自己登記的；0＝登入過自動記住的，30 天沒用就不算
  at TEXT NOT NULL,
  PRIMARY KEY (fp, net)
) WITHOUT ROWID;
