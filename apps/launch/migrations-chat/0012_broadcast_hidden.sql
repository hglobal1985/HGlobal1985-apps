-- 已收回的群發紀錄保留在「最近的群發」，按「刪除」才從紀錄拿掉（杜杜龍 2026-12-22）。
-- 只能標記隱藏、不可以真的刪掉這一筆：還沒打開 App 的會員要靠它把已經拿到的訊息收回。
ALTER TABLE chat_broadcasts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
