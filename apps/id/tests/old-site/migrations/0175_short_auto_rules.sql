-- 教材自動分類規則（杜杜龍 2026-12-07）：
-- 1. 每個教材自己的「短片」：is_short＝目前是不是短片；short_manual＝1 表示管理員手動勾過／取消過（自動規則不再改它，重新掃描時另外詢問）。
-- 2. 課程清單類型 list_type：mixed 混合類（預設）、shorts 短片類（底下影片一律算短片）、theme 主題類（底下教材一律算主題）。
--    系列卡設定優先（series_settings.list_type 不是 mixed 時，整個系列的教材卡一律照系列）；否則看教材卡自己的設定。
ALTER TABLE lessons ADD COLUMN is_short INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lessons ADD COLUMN short_manual INTEGER NOT NULL DEFAULT 0;
ALTER TABLE courses ADD COLUMN list_type TEXT NOT NULL DEFAULT 'mixed';
ALTER TABLE series_settings ADD COLUMN list_type TEXT NOT NULL DEFAULT 'mixed';
CREATE INDEX IF NOT EXISTS idx_lessons_media_ref ON lessons(media_ref);

-- 舊的「短片專輯」勾選（課程層級）＝新的「短片類」。
UPDATE courses SET list_type = 'shorts' WHERE is_shorts = 1;

-- 第一次全站掃描（預設 15 分鐘）：單一影片來源（YouTube／Mux）、片長未滿 15 分鐘、不是被裁切成多段的同一支影片。
UPDATE lessons SET is_short = 1
WHERE kind IN ('chapter', 'material') AND is_full = 0 AND media_type IN ('youtube', 'mux') AND media_ref IS NOT NULL
  AND start_seconds IS NULL AND end_seconds IS NULL AND duration_minutes > 0 AND duration_minutes <= 15
  AND NOT EXISTS (SELECT 1 FROM lessons o WHERE o.media_ref = lessons.media_ref AND o.id <> lessons.id AND (o.start_seconds IS NOT NULL OR o.end_seconds IS NOT NULL));

-- 杜杜龍指定：寰宇文化、美力之星＝短片類；安麗新品與特惠直播培訓＝主題類。
INSERT OR IGNORE INTO series_settings (series) VALUES ('寰宇文化'), ('美力之星'), ('安麗新品與特惠直播培訓');
UPDATE series_settings SET list_type = 'shorts' WHERE series IN ('寰宇文化', '美力之星');
UPDATE series_settings SET list_type = 'theme' WHERE series = '安麗新品與特惠直播培訓';
