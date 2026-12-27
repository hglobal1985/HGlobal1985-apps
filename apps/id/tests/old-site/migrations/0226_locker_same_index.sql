-- 「別的會員也存過一樣的檔案」提醒（杜杜龍 2026-12-12）：跨儲存櫃比對用的索引。
CREATE INDEX IF NOT EXISTS idx_locker_items_hash_all ON locker_items(content_hash);
CREATE INDEX IF NOT EXISTS idx_locker_items_size ON locker_items(kind, bytes_before);
CREATE INDEX IF NOT EXISTS idx_locker_items_url ON locker_items(url);
