-- 同步網頁檔案（杜杜龍 2026-12-08）：定期讀一個公開網頁，把裡面的檔案連結（PDF、簡報、文件…）匯成教材（只存連結，不複製檔案）。
-- 第一個用途：安麗希望工場「年度報告」頁 → 品牌館「希望工場」卡的「檔案」分類。和雲端資料夾同步一樣，每週自動檢查一次有沒有新檔案。
CREATE TABLE page_syncs (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL DEFAULT '',
  last_synced_at TEXT,
  last_imported INTEGER NOT NULL DEFAULT 0,
  last_total INTEGER NOT NULL DEFAULT 0,
  last_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_page_syncs_course ON page_syncs (course_id);
