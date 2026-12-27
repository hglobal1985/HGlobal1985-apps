-- Line儲存櫃：LINE 傳來的活動海報自動辨識（杜杜龍 2026-12-12）。
-- ocr_text＝圖上的文字；event_date＝活動日期（讀得出日期才算海報）；ocr_status：''＝待辨識、working、done、failed。
-- 只辨識「從 LINE 傳來的照片」（source = 'line'）；在行動大學上傳的（含搬過來的成交百寶箱）不辨識。
ALTER TABLE locker_items ADD COLUMN ocr_text TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_items ADD COLUMN event_date TEXT;
ALTER TABLE locker_items ADD COLUMN ocr_status TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_items ADD COLUMN ocr_at TEXT;
CREATE INDEX idx_locker_items_ocr ON locker_items(ocr_status, source, kind);
