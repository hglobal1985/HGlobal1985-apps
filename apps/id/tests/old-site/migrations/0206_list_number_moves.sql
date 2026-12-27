-- 我的清單第一次分享要先填會員編號（杜杜龍 2026-12-10）：填了新編號，這位會員所有清單與書櫃的網址編號跟著換；
-- 舊編號記在這裡，舊的分享網址（/舊編號/網址名稱、/舊編號）仍然找得到。
CREATE TABLE IF NOT EXISTS my_list_number_moves (
  old_number TEXT PRIMARY KEY,
  new_number TEXT NOT NULL,
  owner_sub TEXT NOT NULL,
  moved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
