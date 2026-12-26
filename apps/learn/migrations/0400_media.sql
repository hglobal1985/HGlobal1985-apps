-- 圖片、下載、開場短影音（負責：4 編）

CREATE TABLE images (                  -- 新網站上傳過的圖：同一張圖再上傳一次就沿用同一份
  key TEXT PRIMARY KEY,
  hash TEXT NOT NULL,                  -- 上傳進來的內容的指紋
  kind TEXT NOT NULL,                  -- 照哪一種規格存的（cover、edm、center、photo、logo）
  bytes INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0   -- 1＝上傳七天後看過，有人在用
) WITHOUT ROWID;
CREATE INDEX images_hash ON images(hash, kind);
CREATE INDEX images_new ON images(at) WHERE checked = 0;

CREATE TABLE file_trash (              -- 圖片和檔案的回收桶：30 天後才真的刪
  key TEXT PRIMARY KEY,
  bytes INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',     -- replaced 換掉、dup 一樣的、deleted 刪除、unused 沒人用
  by_id TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  purge_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX file_trash_purge ON file_trash(purge_at);

CREATE TABLE thumb_use (               -- 每個月新做了幾張縮圖（Cloudflare 照這個算錢）
  month TEXT NOT NULL,                 -- 2026-12
  kind TEXT NOT NULL,                  -- cover、album
  n INTEGER NOT NULL,
  PRIMARY KEY (month, kind)
) WITHOUT ROWID;

CREATE TABLE download_tickets (        -- 一次性的下載連結（id 開頭 pl- 的是「直接播放」，三小時內可以重複讀）
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  course_id TEXT NOT NULL DEFAULT '',
  member_id TEXT NOT NULL,
  r2 TEXT NOT NULL,                    -- 檔案放在哪裡（開連結的當下）
  name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT '',
  until TEXT NOT NULL,
  used_at TEXT,
  used_ip TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
CREATE INDEX download_tickets_until ON download_tickets(until);

CREATE TABLE downloads (               -- 誰下載了什麼
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  course_id TEXT NOT NULL DEFAULT '',
  member_id TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX downloads_member ON downloads(member_id, at);
CREATE INDEX downloads_file ON downloads(file_id);
CREATE INDEX downloads_course ON downloads(course_id, at);

CREATE TABLE cover_picks (             -- AI 挑封面：這支影片挑到哪幾格
  target TEXT PRIMARY KEY,             -- lesson:<教材>、blob:<檔案指紋>
  basis TEXT NOT NULL DEFAULT '',      -- 影片和起訖；變了就要重挑
  status TEXT NOT NULL DEFAULT 'wait', -- wait、done、fail
  picks_json TEXT NOT NULL DEFAULT '[]', -- [{ key, sec, score, why }]
  chosen INTEGER NOT NULL DEFAULT 0,
  manual INTEGER NOT NULL DEFAULT 0,   -- 1＝人選的，不再自動換
  tries INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX cover_picks_status ON cover_picks(status, at);

CREATE TABLE clips (                   -- 開場短影音：每一張大卡放幾支 50 秒的代表短片
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- series、brand
  target_id TEXT NOT NULL,
  pos REAL NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  file_key TEXT NOT NULL,
  cover_key TEXT,
  seconds REAL NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,   -- 1＝先收起來
  source TEXT NOT NULL DEFAULT '',     -- 從哪支影片剪的（檔名、第幾秒）
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX clips_target ON clips(kind, target_id, pos);

-- 「這張圖、這個檔案還有沒有人用」要查得快
CREATE INDEX lessons_cover ON lessons(cover_key) WHERE cover_key IS NOT NULL;
CREATE INDEX lessons_still ON lessons(still_key) WHERE still_key IS NOT NULL;
CREATE INDEX attachments_file ON attachments(file_key) WHERE file_key IS NOT NULL;
CREATE INDEX person_photos_cover ON person_photos(cover_key);

-- 固定縮圖什麼時候該抓（空白＝不用抓）、試了幾次
ALTER TABLE lessons ADD COLUMN still_due TEXT;
ALTER TABLE lessons ADD COLUMN still_tries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX lessons_still_due ON lessons(still_due) WHERE still_due IS NOT NULL;
CREATE INDEX lessons_still_bad ON lessons(still_tries) WHERE still_tries > 0;
