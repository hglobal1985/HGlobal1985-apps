-- 會員帳號合併（中央串接指令 2026-12-20.1，三、30）：中央把兩個帳號併成一個時，行動大學把被併掉那位的資料搬到保留的那位。
-- 這裡只記「誰併進誰、什麼時候搬的」，方便補抓與重做（可重複執行）；不存任何個人資料。
CREATE TABLE member_merges (
  dropped TEXT PRIMARY KEY,
  kept TEXT NOT NULL,
  merged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  moved INTEGER NOT NULL DEFAULT 0
);
-- 向中央補抓合併紀錄的進度（GET /v1/apps/learn/members/merged?since=）
CREATE TABLE member_merge_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_since INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT
);
INSERT INTO member_merge_state (id, next_since) VALUES (1, 0);
