-- 官方 LINE：綁定、收件匣、收回、上架、小編專區（負責：5 說）。line_id＝LINE 給每個人的編號。

CREATE TABLE line_binds (              -- 會員綁定的 LINE（一位可以綁不只一個）
  line_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  -- 現在掛在他 LINE 裡的圖文選單。
  menu_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_binds_member ON line_binds(member_id);
CREATE INDEX line_binds_bare ON line_binds(line_id) WHERE menu_id = ''; -- 還沒掛上「容量統計」那張選單的

CREATE TABLE line_left (               -- 解除過綁定的：不會再自動綁回去
  member_id TEXT NOT NULL,
  line_id TEXT NOT NULL,
  by_id TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, line_id)
) WITHOUT ROWID;

CREATE TABLE line_friends (            -- 這個 LINE 現在是不是官方帳號的好友（超過一天再問一次 LINE）
  line_id TEXT PRIMARY KEY,
  friend INTEGER NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE line_codes (              -- 綁定連結裡的代碼
  code TEXT PRIMARY KEY,
  line_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',       -- LINE 上的名字：綁定頁給他確認是哪一個 LINE
  replied_at TEXT NOT NULL DEFAULT '', -- 上次回他「還沒綁定」的時間：一次傳很多張只回一次
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_codes_line ON line_codes(line_id, created_at);

CREATE TABLE line_events (             -- LINE 送來的每一件事：同一件送兩次（停機後重送、它自己重試）只做一次
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_events_at ON line_events(at);

CREATE TABLE line_inbox (              -- 收件匣：傳來的東西先記下來，存好為止；留 30 天
  message_id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- image、video、audio、file、text
  name TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'wait',  -- wait 等著存、hold 還沒綁定先保留、doing 正在存、done 存好、same 以前存過、skip 不能存、fail 存不成
  held INTEGER NOT NULL DEFAULT 0,     -- 1＝內容已經先存進 line-hold/（還沒綁定的）
  tries INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',       -- 存不成、以前存過的說明
  files_json TEXT,                     -- 存成了哪幾個檔案
  replied INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL,               -- LINE 說他什麼時候傳的
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_inbox_line ON line_inbox(line_id, created_at);
CREATE INDEX line_inbox_todo ON line_inbox(created_at) WHERE state IN ('wait', 'doing', 'hold');
CREATE INDEX line_inbox_old ON line_inbox(created_at);

CREATE TABLE line_undos (              -- 可以收回的：save 存進雲端的這一批、publish 上架到中心的
  id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',      -- 2 張照片
  data_json TEXT NOT NULL,             -- save：files（存了哪幾個）、binned（收回時真的收走的）；publish：pubs（換掉了什麼）、offers（卡片上的哪幾張）
  created_at TEXT NOT NULL,
  undone_at TEXT                       -- 收回的時間；放回來就清掉
) WITHOUT ROWID;
CREATE INDEX line_undos_at ON line_undos(created_at);

CREATE TABLE line_offers (             -- 卡片上的「上架」鈕：哪一張照片、上架到哪個中心
  id TEXT PRIMARY KEY,
  batch TEXT NOT NULL,                 -- 同一張卡片上的
  line_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- schedule 課表、poster 活動 EDM
  unit_id TEXT NOT NULL,
  month TEXT NOT NULL DEFAULT '',      -- 課表是哪個月（2027-01）
  happened_on TEXT,
  state TEXT NOT NULL DEFAULT 'offer', -- offer、work 正在上架、done、no
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX line_offers_batch ON line_offers(batch);
CREATE INDEX line_offers_at ON line_offers(created_at);
CREATE INDEX line_offers_file ON line_offers(file_id);

CREATE TABLE line_editors (            -- 小編專區：按了「上架課表／EDM」以後 30 分鐘內傳的照片直接上架
  line_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  month TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE line_menu (               -- 聊天室下方那兩張選單現在的狀態（只有一列）
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version TEXT NOT NULL DEFAULT '',
  menu_id TEXT NOT NULL DEFAULT '',    -- 還沒綁定的人看到的（預設）
  bound_id TEXT NOT NULL DEFAULT '',   -- 綁定好的人看到的
  old_json TEXT NOT NULL DEFAULT '[]', -- 換掉的舊選單：等大家都換好才刪
  force INTEGER NOT NULL DEFAULT 0,    -- 1＝要重新做一次
  error TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
