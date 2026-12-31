-- 中心的相簿和 EDM 是同一套（杜杜龍 2026-12-31）：EDM 也可以開一本一本的、設誰看得到、自己排順序。
ALTER TABLE center_albums ADD COLUMN use TEXT NOT NULL DEFAULT 'cover';  -- cover 相簿／edm 活動海報
-- 一律最新的在前；管理員自己拖過的那幾張記 by_hand＝1，照 pos 排。以前的 pos 只是上傳的先後，不算自己排的。
ALTER TABLE photos ADD COLUMN by_hand INTEGER NOT NULL DEFAULT 0;
-- 人自己填的日期。沒填的照順序找：照片原檔的拍攝時間 → 圖上寫的活動日期 → 上傳那天（domains/albums/photos.ts 的 dayOfPhoto）。
ALTER TABLE photos ADD COLUMN day TEXT;
INSERT INTO versions (k, n) VALUES ('centers', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1;
