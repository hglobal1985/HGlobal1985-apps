-- 區塊分享網址的永久編號（杜杜龍 2026-12-12「區塊的編號要永久固定，不可因為移動順序而失效」）：
-- 每門課裡的每個區塊一個固定數字（網址 ?b=數字），順序改變不會變；區塊刪除後這筆保留（號碼不再給別的區塊）。
CREATE TABLE IF NOT EXISTS block_share_nos (
  course_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  no INTEGER NOT NULL CHECK (no > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (course_id, no),
  UNIQUE (course_id, block_id)
);
