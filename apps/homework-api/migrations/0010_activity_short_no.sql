-- 課程短網址編號（杜杜龍 2026-12-02）：每門課程一個從 1 開始的純數字編號（網址 /1、/2…，位數自動增加），依建立順序補上舊資料。
ALTER TABLE activities ADD COLUMN short_no INTEGER;
UPDATE activities SET short_no = (SELECT COUNT(*) FROM activities b WHERE b.created_at < activities.created_at OR (b.created_at = activities.created_at AND b.id <= activities.id));
CREATE UNIQUE INDEX IF NOT EXISTS idx_activities_short_no ON activities (short_no);
