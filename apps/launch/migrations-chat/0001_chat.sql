-- 聊天（杜杜龍 2026-12-18）。獨立資料庫 learn-chat：訊息量會遠大於其他資料，不和課程、報名擠同一個資料庫。
-- 設計原則（不可以為了方便而破壞）：
-- 1. 聊天清單＝chat_members 以 (sub, last_at) 索引讀一頁；未讀數、最後一則直接記在這一列，清單永遠不用去數訊息。
-- 2. 聊天室＝chat_msgs 以 (conv_id, seq) 主鍵讀一頁；每個對話自己從 1 編號，歷史再多也只讀要顯示的那一頁。
-- 3. 訊息永久保留、沒有刪除（杜杜龍：所有留言都無法刪除）。
-- 4. 檔案不存第二份：訊息只記傳送者 LINE雲頻道裡的檔案編號（ref）。

-- 會員名錄：會員開聊天時登記自己（名字、頭像、中心），「同中心」名單從這裡來。code＝加好友用的短碼（QR 內容）。
CREATE TABLE IF NOT EXISTS chat_people (
  sub TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  center_key TEXT NOT NULL DEFAULT '',
  center_label TEXT NOT NULL DEFAULT '',
  rank_label TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  team_at TEXT NOT NULL DEFAULT '',
  seen_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_people_code ON chat_people(code);
CREATE INDEX IF NOT EXISTS idx_chat_people_center ON chat_people(center_key, name);

-- 好友（互相各一列）。
CREATE TABLE IF NOT EXISTS chat_friends (
  sub TEXT NOT NULL,
  friend_sub TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (sub, friend_sub)
) WITHOUT ROWID;

-- 上線／下線關係（從中央的團隊名單同步來）：rel 4＝對方是我的上線、8＝對方是我的下線。
CREATE TABLE IF NOT EXISTS chat_links (
  sub TEXT NOT NULL,
  other_sub TEXT NOT NULL,
  rel INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (sub, other_sub)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_chat_links_rel ON chat_links(sub, rel);

-- 對話（1 對 1：a_sub < b_sub，同兩個人永遠同一個對話）。整數編號：訊息表的主鍵才會小。
CREATE TABLE IF NOT EXISTS chat_convs (
  id INTEGER PRIMARY KEY,
  a_sub TEXT NOT NULL,
  b_sub TEXT NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (a_sub, b_sub)
);

-- 每個人的聊天清單列（一個對話兩個人各一列）。
CREATE TABLE IF NOT EXISTS chat_members (
  sub TEXT NOT NULL,
  conv_id INTEGER NOT NULL,
  peer_sub TEXT NOT NULL,
  read_seq INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL DEFAULT '',
  last_text TEXT NOT NULL DEFAULT '',
  last_mine INTEGER NOT NULL DEFAULT 0,
  pinned_at TEXT,
  PRIMARY KEY (sub, conv_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_chat_members_list ON chat_members(sub, last_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_members_unread ON chat_members(sub) WHERE unread > 0;
CREATE INDEX IF NOT EXISTS idx_chat_members_peer ON chat_members(sub, peer_sub);

-- 訊息。kind：text 文字｜image 照片｜video 影片｜file 檔案｜link 連結。
CREATE TABLE IF NOT EXISTS chat_msgs (
  conv_id INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  by_sub TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'text',
  body TEXT NOT NULL DEFAULT '',
  ref TEXT,
  meta TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (conv_id, seq)
) WITHOUT ROWID;
