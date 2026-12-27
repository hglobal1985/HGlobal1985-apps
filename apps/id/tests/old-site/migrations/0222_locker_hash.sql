-- Line儲存櫃重複檔案偵測（杜杜龍 2026-12-11）：照片存原檔內容的指紋（SHA-256），同一個儲存櫃再傳一樣的就不存、回覆告知。
ALTER TABLE locker_items ADD COLUMN content_hash TEXT;
CREATE INDEX idx_locker_items_hash ON locker_items(owner_sub, content_hash);
