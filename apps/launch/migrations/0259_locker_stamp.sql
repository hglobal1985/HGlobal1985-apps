-- 浮水印日期（杜杜龍 2026-12-16）：照片／影片畫面上的日期文字（例如手機自動加的「2026年11月14日 15:02」），AI 只看畫面下方一小塊讀出來，寫進 taken_at。
-- stamp_status：空＝待辨識、working、done（讀到日期）、none（沒有日期文字）、skip（不辨識：照片已有拍攝日期、影片太大或太長）、failed。
ALTER TABLE locker_items ADD COLUMN stamp_status TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_items ADD COLUMN stamp_at TEXT;
CREATE INDEX IF NOT EXISTS idx_locker_items_stamp ON locker_items (stamp_status, created_at);
