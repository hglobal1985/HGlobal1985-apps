-- 頻道訂閱與檔案按讚（杜杜龍 2026-12-17）：「頻道」＝會員的 Line儲存櫃／個人資訊頁。
-- channel_subs：誰訂閱了誰的頻道（再按一次＝取消）。作者有新內容時，站內通知訂閱者（不寄 Email）。
CREATE TABLE channel_subs (
  owner_sub TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (owner_sub, member_sub)
);
CREATE INDEX channel_subs_member ON channel_subs(member_sub);
-- locker_item_likes：儲存櫃檔案的讚，每位會員每個檔案一次（再按一次＝收回）。
CREATE TABLE locker_item_likes (
  item_id TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (item_id, member_sub)
);
CREATE INDEX locker_item_likes_member ON locker_item_likes(member_sub);
-- 這個檔案有沒有通知過頻道訂閱者（0＝還沒）。舊檔案一律當作通知過，不補發。
ALTER TABLE locker_items ADD COLUMN channel_told INTEGER NOT NULL DEFAULT 0;
UPDATE locker_items SET channel_told = 1;
