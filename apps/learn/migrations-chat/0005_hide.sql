-- 隱藏對話，和刪除帳號的人的對話封存（docs/new/04-會員.md「刪除帳號」）。
-- hidden_at：這一邊把對話從清單收起來的時間，只影響自己。NULL＝照常列；'lost'＝對方很久以前就刪除、名字也找不回來，清單和「已隱藏」都不列。
-- 訊息都還在；收起來的不列、未讀也不算。
ALTER TABLE chat_members ADD COLUMN hidden_at TEXT;
-- gone_at：這位什麼時候刪除帳號（回來就清空）。名冊問不到的時候，靠它擋住還要傳給他的訊息。
ALTER TABLE chat_people ADD COLUMN gone_at TEXT;
-- 「已隱藏的對話」那一頁和它的數字用；只有收起來的才佔位置。
CREATE INDEX chat_members_hidden ON chat_members(sub, hidden_at) WHERE hidden_at IS NOT NULL;
