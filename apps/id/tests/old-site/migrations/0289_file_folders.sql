-- 檔案總管的資料夾（杜杜龍 2026-12-19 第三批）：可以多層；一個檔案最多放在一個資料夾（品牌仍是標籤，可以多個）。
-- 資料夾自己有「誰看得到」；改資料夾的權限＝一次套用到裡面（含子資料夾）全部檔案，之後單一檔案仍可個別改。
CREATE TABLE file_folders (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  aud TEXT NOT NULL DEFAULT 'members',
  level TEXT NOT NULL DEFAULT 'custom',
  level_rule TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_file_folders_parent ON file_folders(parent_id, name);
ALTER TABLE file_meta ADD COLUMN folder_id TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_file_meta_folder ON file_meta(folder_id, item_id);
