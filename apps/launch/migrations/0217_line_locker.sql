-- Line儲存櫃（杜杜龍 2026-12-11）：會員把照片、影片、網址連結、其他檔案傳給官方 LINE 帳號，自動存進自己的儲存櫃。
-- 規則見 docs/rules/line-locker.md。

-- LINE 帳號 ↔ 行動大學會員的綁定（一個 LINE 帳號只綁一位會員；一位會員可以綁好幾個 LINE 帳號）。
CREATE TABLE line_binds (
  line_user_id TEXT PRIMARY KEY,
  member_sub TEXT NOT NULL,
  line_name TEXT NOT NULL DEFAULT '',
  target_owner TEXT NOT NULL DEFAULT '',   -- 傳進來的東西放進誰的儲存櫃（''＝自己的；共同協作者可以指定別人的）
  last_reply_at TEXT,                      -- 上次回覆 LINE 的時間（一次傳很多張時只回一則，不洗版）
  bound_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_line_binds_member ON line_binds(member_sub);

-- 綁定連結的代碼（還沒綁定的 LINE 帳號，第一次加好友或傳訊息時發一個；一個 LINE 帳號一個）。
CREATE TABLE line_bind_codes (
  code TEXT PRIMARY KEY,
  line_user_id TEXT NOT NULL UNIQUE,
  line_name TEXT NOT NULL DEFAULT '',
  last_reply_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 收件匣：LINE 傳來、還沒存好的訊息（先記下來立刻回應 LINE，再在背景下載存檔；失敗會由排程重試）。
CREATE TABLE line_inbox (
  message_id TEXT PRIMARY KEY,             -- LINE 訊息編號（同一則不會處理兩次）
  line_user_id TEXT NOT NULL,
  kind TEXT NOT NULL,                      -- image／video／audio／file／text
  file_name TEXT NOT NULL DEFAULT '',
  file_size INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',  -- pending 待處理／work 處理中／done 完成／fail 失敗／skip 不處理
  tries INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_line_inbox_status ON line_inbox(status, created_at);
CREATE INDEX idx_line_inbox_user ON line_inbox(line_user_id, status);

-- 儲存櫃：一位會員一個。在「檔案與相簿 › Line儲存櫃」底下是一個用真實姓名命名的資料夾。
CREATE TABLE lockers (
  owner_sub TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL DEFAULT '',     -- 資料夾名稱＝會員真實姓名（沒填就用暱稱）
  slug TEXT NOT NULL DEFAULT '',           -- 網址名稱（空白＝用 owner_name）
  center_key TEXT,                         -- 擁有者的中心（「同中心可看」用）
  center_label TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'center', 'rank', 'link', 'private')),
  min_rank TEXT NOT NULL DEFAULT '',       -- visibility＝rank 時的最低獎銜代碼
  link_token TEXT NOT NULL DEFAULT '',     -- visibility＝link 時網址要帶的鑰匙
  invite_token TEXT NOT NULL DEFAULT '',   -- 共同協作者的邀請連結鑰匙（擁有者可以重設，舊連結就失效）
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 共同協作者（任何獎銜都可以）：可以上傳、新增資料夾、整理；不能改瀏覽權限與協作者名單。
CREATE TABLE locker_members (
  owner_sub TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  member_avatar TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (owner_sub, member_sub)
);
CREATE INDEX idx_locker_members_member ON locker_members(member_sub);

-- 儲存櫃裡的資料夾（可多層）。
CREATE TABLE locker_folders (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  parent_id TEXT NOT NULL DEFAULT '',      -- ''＝儲存櫃最上層
  name TEXT NOT NULL,
  slug TEXT NOT NULL DEFAULT '',           -- 網址名稱（空白＝用 name）
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (owner_sub, parent_id, name)
);

-- 儲存櫃裡的每一個檔案：照片、影片、網址連結、其他檔案。id 就是分享網址 /f/編號，永久不變。
CREATE TABLE locker_items (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  folder_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'link', 'file')),
  name TEXT NOT NULL DEFAULT '',
  r2_key TEXT,
  thumb_key TEXT,
  url TEXT,                                -- kind＝link 的網址
  mime TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,        -- 目前佔用的空間（主檔＋縮圖）
  bytes_before INTEGER NOT NULL DEFAULT 0, -- 壓縮前的大小
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  compress TEXT NOT NULL DEFAULT '',       -- ''＝不用壓／已處理；pending＝影片等有人用瀏覽器壓縮；done＝壓過了
  source TEXT NOT NULL DEFAULT 'line',     -- line＝LINE 傳來；upload＝在行動大學上傳
  src_ref TEXT,                            -- LINE 訊息編號（＋#第幾個網址），同一則不會存兩次
  created_by TEXT,
  created_name TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_locker_items_owner ON locker_items(owner_sub, folder_id, created_at);
CREATE UNIQUE INDEX idx_locker_items_src ON locker_items(src_ref) WHERE src_ref IS NOT NULL;
