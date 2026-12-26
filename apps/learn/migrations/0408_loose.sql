-- 沒有人在用的檔案（負責：4 編）。每天半夜數儲存空間的時候順便記下來，後台打開就不用整個桶子翻一次。
CREATE TABLE loose_files (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- pic 照片、file 其他檔案
  bytes INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL                     -- 什麼時候上傳的
) WITHOUT ROWID;
CREATE INDEX loose_files_kind ON loose_files(kind, at);

-- 可以再壓小的舊圖：一樣是半夜數的時候記下來；按了「全部壓小」才會動，每張只壓一次。
CREATE TABLE big_pics (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- 照哪一種規格壓：cover、edm、center、album
  bytes INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'new',   -- new 還沒決定、wait 排隊中、done 壓好了（或本來就夠小）、fail 壓不了
  saved INTEGER NOT NULL DEFAULT 0     -- 省了多少
) WITHOUT ROWID;
CREATE INDEX big_pics_state ON big_pics(state);
