-- 課程檔案下載（檔案庫）（負責：5 說）
-- 課程裡的檔案直接從課程讀，這裡只記「另外加上去的」。直接放進來、不在課程裡的檔案和資料夾，
-- 存在雲端檔案那幾張表（locker_files、locker_folders），主人寫 depot。

CREATE TABLE depot_files (             -- 有記過東西的檔案才有一列
  file_id TEXT PRIMARY KEY,            -- attachments.id 或 locker_files.id
  folder_id TEXT NOT NULL DEFAULT '',  -- 課程裡的檔案放在哪個資料夾（直接放進來的看 locker_files.folder_id）
  note TEXT NOT NULL DEFAULT '',       -- 備註（只有管理員看得到）
  views INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE depot_tags (              -- 標籤＝品牌或課程的分類；名稱一律讀品牌、讀課程，這裡只放永久編號和樣子
  no INTEGER PRIMARY KEY AUTOINCREMENT, -- 永久編號：/tag/12。不刪、不給別的標籤用
  kind TEXT NOT NULL,                  -- brand、cat
  ref TEXT NOT NULL,                   -- 品牌編號，或分類的名稱
  slug TEXT,                           -- 短網址：/tag/opp
  emoji TEXT NOT NULL DEFAULT '',
  logo_key TEXT,                       -- 分類自己的圖（品牌用品牌的）
  bg_key TEXT,
  bg_color TEXT NOT NULL DEFAULT '',
  art_ver INTEGER NOT NULL DEFAULT 0,
  same_no INTEGER,                     -- 分類被合併時：現在是哪一個；-1＝全站刪掉了
  old_id TEXT,                         -- 舊網站的分類編號：以前的連結 /files?brand=c… 還認得
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX depot_tags_ref ON depot_tags(kind, ref);
CREATE UNIQUE INDEX depot_tags_slug ON depot_tags(slug) WHERE slug IS NOT NULL;

CREATE TABLE depot_file_tags (         -- 自己貼上去的（課程的品牌、分類自動帶，不在這裡）
  file_id TEXT NOT NULL,
  tag_no INTEGER NOT NULL,
  PRIMARY KEY (file_id, tag_no)
) WITHOUT ROWID;

CREATE TABLE depot_versions (          -- 直接放進來的檔案換過內容：留最近三版
  file_id TEXT NOT NULL,
  v INTEGER NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  file_key TEXT,
  hash TEXT,
  url TEXT,
  mime TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (file_id, v)
) WITHOUT ROWID;

CREATE TABLE depot_asks (              -- 管理員想要的新標籤，超級管理員在「今天」決定
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  file_id TEXT NOT NULL DEFAULT '',    -- 在整理哪一個檔案時想到的：通過就順便貼上
  member_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'wait',  -- wait、ok、no
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  done_at TEXT
) WITHOUT ROWID;
CREATE INDEX depot_asks_wait ON depot_asks(created_at) WHERE state = 'wait';

CREATE TABLE depot_old (               -- 以前分享出去的 /f/<檔案庫編號> → 現在是哪一筆教材的檔案
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX downloads_at ON downloads(at); -- 後台：最近三十天下載最多的檔案
