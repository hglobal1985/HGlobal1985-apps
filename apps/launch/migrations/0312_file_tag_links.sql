-- 檔案下載的標籤（品牌＋分類）的永久編號、自訂短網址、代表圖示（杜杜龍 2026-12-21）。
-- 永久網址 /tag/編號（依序自動編號、永遠不變、不會重複使用）；短網址 /tag/自訂名稱（例 /tag/opp）；圖示只能是 emoji。
CREATE TABLE IF NOT EXISTS file_tag_links (
  id TEXT PRIMARY KEY,
  no INTEGER NOT NULL UNIQUE,
  slug TEXT UNIQUE,
  emoji TEXT
);
INSERT OR IGNORE INTO file_tag_links (id, no)
SELECT id, ROW_NUMBER() OVER (ORDER BY k, s, c, id)
FROM (
  SELECT id, 0 AS k, sort_order AS s, created_at AS c FROM brand_logos
  UNION ALL
  SELECT id, 1 AS k, 0 AS s, name AS c FROM file_cats
);
