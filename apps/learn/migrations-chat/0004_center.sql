-- 寰宇總部的人分兩個開關：可以看和回覆、可以群發。原本名單上的兩個都打開。
ALTER TABLE chat_secretaries ADD COLUMN can_read INTEGER NOT NULL DEFAULT 1;
ALTER TABLE chat_secretaries ADD COLUMN can_send INTEGER NOT NULL DEFAULT 1;
-- 分享時用哪個中心的身分（@center:編號）；空的＝照 hq 那一欄。
ALTER TABLE chat_shares ADD COLUMN role TEXT NOT NULL DEFAULT '';
-- 數今天用自己的名義群發過幾次、列同一個身分發過的紀錄。
CREATE INDEX chat_broadcasts_by ON chat_broadcasts(by_sub, sender, created_at);
CREATE INDEX chat_broadcasts_from ON chat_broadcasts(sender, id DESC);
