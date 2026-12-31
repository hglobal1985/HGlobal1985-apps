-- 人物照可以一張一張設成不公開（杜杜龍 2026-12-31）：1＝前台全部不出現、不能下載，管理照片的人還看得到。
-- 不公開的檔案放在 hide/ 底下，公開圖片的網址拿不到（domains/people/photos.ts）。
ALTER TABLE person_photos ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
INSERT INTO versions (k, n) VALUES ('catalog', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1;
