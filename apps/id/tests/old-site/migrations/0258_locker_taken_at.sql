-- 儲存櫃照片的拍攝日期（杜杜龍 2026-12-16：縮圖日期順位＝AI 活動日期 ＞ 照片拍攝日期（EXIF）＞ 上傳日期）。
-- 存檔時從原始檔讀出（壓縮後的檔案沒有 EXIF，舊的照片補不回來，維持空的＝用上傳日期）。
ALTER TABLE locker_items ADD COLUMN taken_at TEXT;
