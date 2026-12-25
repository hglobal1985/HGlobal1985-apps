-- 聊天資料庫 hg-chat：清單、好友、群發、和官方 LINE 的往來紀錄。
-- 訊息本身不在這裡：每一個對話有自己的聊天室（Durable Object ChatRoom，名字＝c＋對話編號），所以對話編號永遠不可以改、不可以重複用。

-- 打開過聊天的人。名字和頭像是抄本，名冊問不到的時候才用。
CREATE TABLE chat_people (
  sub TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,                    -- 沒有會員編號的人，加好友的條碼裡放這個短碼
  seen_at TEXT NOT NULL,
  bc_rev INTEGER NOT NULL DEFAULT 0      -- 群發已經放進他對話的，到第幾號
) WITHOUT ROWID;
CREATE UNIQUE INDEX chat_people_code ON chat_people(code);

-- 好友：兩個方向各一列。
CREATE TABLE chat_friends (
  sub TEXT NOT NULL,
  friend_sub TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (sub, friend_sub)
) WITHOUT ROWID;

-- 自己把人加進的分類（好友 1、中心 2、上線 4、下線 8，加起來存）；只影響自己看到的清單。
CREATE TABLE chat_tags (
  sub TEXT NOT NULL,
  other_sub TEXT NOT NULL,
  tags INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (sub, other_sub)
) WITHOUT ROWID;

-- 可以代表寰宇總部回訊息的人。一位都沒有＝有「總部秘書」職務的人。
CREATE TABLE chat_secretaries (
  sub TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;

-- 兩個人一個對話；a_sub 一定比 b_sub 小。這裡的列只會加，不可以刪（編號會被重新用到）。
CREATE TABLE chat_convs (
  id INTEGER PRIMARY KEY,
  a_sub TEXT NOT NULL,
  b_sub TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (a_sub, b_sub)
);

-- 每個人自己的聊天清單。未讀數、最後一則都記在這裡，列清單不用打開任何一間聊天室。
CREATE TABLE chat_members (
  sub TEXT NOT NULL,
  conv_id INTEGER NOT NULL,
  peer_sub TEXT NOT NULL,
  read_seq INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL DEFAULT '',      -- 空白＝還沒說過話，不列出來
  last_text TEXT NOT NULL DEFAULT '',
  last_mine INTEGER NOT NULL DEFAULT 0,
  pinned_at TEXT,
  PRIMARY KEY (sub, conv_id)
) WITHOUT ROWID;
CREATE INDEX chat_members_list ON chat_members(sub, last_at DESC, peer_sub DESC);
CREATE INDEX chat_members_unread ON chat_members(sub) WHERE unread > 0;
CREATE INDEX chat_members_pin ON chat_members(sub, pinned_at) WHERE pinned_at IS NOT NULL;
CREATE INDEX chat_members_peer ON chat_members(sub, peer_sub);

-- 兩個帳號合併以後，聊天室裡面還沒跟著改的：into_id 空白＝這一間換人（from→to），有寫＝把這一間的訊息接到 into_id 那一間。
CREATE TABLE chat_joins (
  conv_id INTEGER PRIMARY KEY,
  into_id INTEGER,
  from_sub TEXT NOT NULL,
  to_sub TEXT NOT NULL,
  at TEXT NOT NULL
);

-- 每週備份：每一間備到第幾則、放在哪一份檔案。
CREATE TABLE chat_backups (
  conv_id INTEGER PRIMARY KEY,
  seq INTEGER NOT NULL,
  day TEXT NOT NULL
);
CREATE INDEX chat_backups_day ON chat_backups(day);

-- 群發。rev＝每次發出、修改、收回都換一個新號碼，會員打開聊天時只補比自己新的那幾號。
CREATE TABLE chat_broadcasts (
  id INTEGER PRIMARY KEY,
  by_sub TEXT NOT NULL,                  -- 按下發送的人
  sender TEXT NOT NULL,                  -- 會員看到是誰發的（自己，或寰宇總部 @secretary）
  parts_json TEXT NOT NULL DEFAULT '[]', -- 內容，一則一項
  filter_json TEXT NOT NULL DEFAULT '{}',
  everyone INTEGER NOT NULL DEFAULT 0,   -- 1＝全部會員，之後才加入的人也收得到
  state TEXT NOT NULL,                   -- sched 預約中、live 已發送、erased 已收回、off 預約取消了
  rev INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  push_n INTEGER NOT NULL DEFAULT 0,
  read_n INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  send_at TEXT NOT NULL,                 -- 什麼時候發；馬上發＝按下去的時間
  live_at TEXT,
  edited_at TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  sweep_left INTEGER NOT NULL DEFAULT 0, -- 收回後還有幾批沒清乾淨（-1＝還沒開始）
  sweep_at TEXT
);
CREATE INDEX chat_broadcasts_rev ON chat_broadcasts(rev);
CREATE INDEX chat_broadcasts_sched ON chat_broadcasts(send_at) WHERE state = 'sched';
CREATE INDEX chat_broadcasts_sweep ON chat_broadcasts(sweep_at) WHERE sweep_left <> 0;

-- 群發的名單；read_at＝他看過的時間。
CREATE TABLE chat_bc_to (
  bc INTEGER NOT NULL,
  sub TEXT NOT NULL,
  read_at TEXT,
  PRIMARY KEY (bc, sub)
) WITHOUT ROWID;

-- 一次分享給很多位時，還沒送完的那一批（內容是私人的，不放進工作清單）；送完就刪。
CREATE TABLE chat_shares (
  id TEXT PRIMARY KEY,
  by_sub TEXT NOT NULL,
  hq INTEGER NOT NULL DEFAULT 0,         -- 1＝用寰宇總部的身分
  msgs_json TEXT NOT NULL,
  to_json TEXT NOT NULL,                 -- 還沒送到的會員
  at TEXT NOT NULL
) WITHOUT ROWID;

-- 訊息裡網址的預覽（標題、小圖），抓過就記著。
CREATE TABLE chat_link_og (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;

-- 和官方 LINE 帳號互傳的紀錄，在聊天裡是「AI助理(LINE)」。
CREATE TABLE chat_line_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  line_user_id TEXT NOT NULL,
  dir TEXT NOT NULL,                     -- in 會員傳來、out 官方帳號回的
  body TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX chat_line_log_user ON chat_line_log(line_user_id, id);
CREATE TABLE chat_line_read (
  sub TEXT PRIMARY KEY,
  last_id INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

-- 兩個帳號合併時的留底（和 hg-learn 的一樣）。
CREATE TABLE merge_rows (
  id INTEGER PRIMARY KEY,
  merge_key TEXT NOT NULL,
  tbl TEXT NOT NULL,
  col TEXT NOT NULL,
  moved INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX merge_rows_key ON merge_rows(merge_key, tbl, col);
CREATE INDEX merge_rows_at ON merge_rows(at);
