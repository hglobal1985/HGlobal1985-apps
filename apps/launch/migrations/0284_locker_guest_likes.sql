-- 訪客也可以按讚（杜杜龍 2026-12-17）：訪客沒有帳號，只累計人數，不記是誰、不記裝置。
ALTER TABLE locker_items ADD COLUMN guest_likes INTEGER NOT NULL DEFAULT 0;
