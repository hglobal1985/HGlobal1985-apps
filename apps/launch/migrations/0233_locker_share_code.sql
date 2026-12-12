-- Line儲存櫃檔案網址改成「西元年份-亂碼」（杜杜龍 2026-12-12：/TW9475831/2026-k7m4x，亂碼 5 個字、猜不到）。
-- share_code＝新網址用的編號（每位會員裡不重複）；舊的流水號 share_no（2026a001）保留，舊網址照樣打得開，不再發新的。
-- locker_items.public／locker_folders.public 多一級：2＝完全公開（訪客也能看）；1＝公開給所有會員；0＝不公開。
ALTER TABLE locker_items ADD COLUMN share_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_locker_items_share_code ON locker_items(owner_sub, share_code) WHERE share_code IS NOT NULL;
