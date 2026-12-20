-- 課程檔案下載的「分類」標籤（杜杜龍 2026-12-20）：分類名稱照課程的分類詞庫（/categories）自動同步，
-- 檔案可以同時貼品牌和分類標籤（同一張 file_brands 表，brand_id 放分類的編號 c…）；這裡只存每個分類的圖片與底色。
CREATE TABLE file_cats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  logo_key TEXT,
  bg_key TEXT,
  bg_color TEXT,
  bg_color_dark TEXT,
  art_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
