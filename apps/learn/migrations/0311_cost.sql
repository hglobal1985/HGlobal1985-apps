-- 雲端花費（負責：3 後台）
CREATE TABLE cloud_days (                -- 每天的雲端用量：這一期到當天為止的累計（每小時更新當天那幾列）
  day TEXT NOT NULL,                     -- Cloudflare 的日期（台灣早上八點換日）
  item TEXT NOT NULL,                    -- 用量保全的項目代號（d1Read、r2Size…）；mux＝影片播放分鐘
  used REAL NOT NULL DEFAULT 0,          -- 已經換成畫面上的單位
  usd REAL NOT NULL DEFAULT 0,           -- 這一期超過免費額度多花的美元
  now REAL,                              -- 儲存空間現在多大（GB）；其他項目空白
  PRIMARY KEY (day, item)
) WITHOUT ROWID;
