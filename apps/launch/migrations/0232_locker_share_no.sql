-- Line儲存櫃檔案的會員編號分享網址（杜杜龍 2026-12-12「連結格式 /TW9475831/2026a001，從 a001 編號到 z999，不夠用就從 aa001 開始」）：
-- share_no＝年份＋字母＋三位數（2026a001）；每位會員、每一年各自編號，照存進來的先後，永久不變。
-- locker_share_seq 記每位會員每年用到第幾號：檔案刪掉號碼也不會再給別的檔案。
ALTER TABLE locker_items ADD COLUMN share_no TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_locker_items_share_no ON locker_items(owner_sub, share_no) WHERE share_no IS NOT NULL;
CREATE TABLE IF NOT EXISTS locker_share_seq (
  owner_sub TEXT NOT NULL,
  year INTEGER NOT NULL,
  last INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_sub, year)
);
