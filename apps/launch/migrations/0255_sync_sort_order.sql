-- 同步清單的上下順序（杜杜龍 2026-12-15「讓我可以移動每個區塊的清單上下」）：YouTube 清單、雲端資料夾、網頁檔案各自排。
-- 數字小的排上面；0＝還沒排過，照建立時間。
ALTER TABLE youtube_syncs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drive_syncs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE page_syncs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
