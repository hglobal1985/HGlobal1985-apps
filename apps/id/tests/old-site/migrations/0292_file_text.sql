-- 檔案總管第七批（杜杜龍 2026-12-19）：文件內文（PDF、PowerPoint、Word、Excel、純文字），上傳時在瀏覽器讀出來，給搜尋用。
-- 一個檔案一列、最多 2 萬字；和 file_meta 分開放，清單查詢不會被長文字拖慢。
CREATE TABLE file_text (
  item_id TEXT PRIMARY KEY,
  body TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
