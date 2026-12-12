-- Line儲存櫃單一檔案頁的留言板（杜杜龍 2026-12-12）：看得到檔案的人就能留言（完全公開的檔案訪客也能留言），每則留言通知上傳者。
-- 欄位比照 course_comments（回覆一層、編輯時間、@標記、訪客防洗版的網路雜湊）；按讚共用 comment_likes。
CREATE TABLE locker_comments (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES locker_items(id) ON DELETE CASCADE,
  owner_sub TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  member_name TEXT NOT NULL,
  body TEXT NOT NULL,
  parent_id TEXT,
  edited_at TEXT,
  mentions TEXT NOT NULL DEFAULT '[]',
  net_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_locker_comments_item ON locker_comments(item_id, created_at);
CREATE INDEX idx_locker_comments_member ON locker_comments(member_sub, created_at);
CREATE INDEX idx_locker_comments_net ON locker_comments(net_hash, created_at);
