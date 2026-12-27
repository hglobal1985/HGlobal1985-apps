-- 教材「開新視窗下載」勾選（杜杜龍 2026-12-06）：NULL＝沒設定過（影片以外的檔案／連結視為已勾選）、1＝勾選、0＝取消。
ALTER TABLE lessons ADD COLUMN open_new INTEGER;
