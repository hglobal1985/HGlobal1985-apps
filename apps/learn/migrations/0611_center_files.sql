-- 中心自己的附件：不用開課程，直接放在中心頁的「附件」（杜杜龍 2026-12-28）
CREATE TABLE center_files (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'file',     -- file 上傳的檔案／link 連結
  type TEXT NOT NULL DEFAULT '',         -- 哪一種（pdf、ppt、web…），決定圖示和怎麼打開
  file_key TEXT,
  hash TEXT,
  url TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT 'hglobal', -- 誰可以打開（判斷在 gate.ts 的 gateCenterFile）
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX center_files_unit ON center_files(unit_id, created_at);
