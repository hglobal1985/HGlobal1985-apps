-- 沒有人在用的檔案（負責：4 編）。每天半夜數儲存空間的時候順便記下來，後台打開就不用整個桶子翻一次。
CREATE TABLE loose_files (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- pic 照片、file 其他檔案
  bytes INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL                     -- 什麼時候上傳的
) WITHOUT ROWID;
CREATE INDEX loose_files_kind ON loose_files(kind, at);
