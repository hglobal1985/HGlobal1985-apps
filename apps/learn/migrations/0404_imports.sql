-- 匯入（負責：4 編）

CREATE TABLE syncs (                   -- 一份設好的匯入：播放清單、雲端資料夾、網頁上的檔案 → 哪一張卡
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- list 影片播放清單／drive 雲端資料夾／page 網頁
  ref TEXT NOT NULL,                   -- 清單、資料夾的編號；網頁就是網址
  url TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  course_id TEXT NOT NULL,
  block_id TEXT NOT NULL DEFAULT '',   -- 指定放在哪個區塊；空白＝整張卡
  rule_json TEXT NOT NULL,             -- 名稱怎麼取、只加哪些、放哪裡（packages/shared/src/imports.ts 的 Rule）
  every INTEGER NOT NULL DEFAULT 7,    -- 幾天自動檢查一次；0＝不自動
  weekday INTEGER,                     -- 固定星期幾（0＝日）
  pos INTEGER NOT NULL DEFAULT 0,
  next_at TEXT,                        -- 下一次自動檢查
  last_at TEXT,
  last_added INTEGER NOT NULL DEFAULT 0,
  last_total INTEGER NOT NULL DEFAULT 0,
  last_note TEXT NOT NULL DEFAULT '',
  fails INTEGER NOT NULL DEFAULT 0,    -- 連續幾次讀不到
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  ver TEXT NOT NULL DEFAULT ''
);
CREATE INDEX syncs_course ON syncs(course_id);
CREATE INDEX syncs_next ON syncs(next_at) WHERE next_at IS NOT NULL;

CREATE TABLE sync_items (              -- 每張卡加過哪些：刪掉的不會再加回來；名稱自己改過的不會被改回去
  course_id TEXT NOT NULL,
  ref TEXT NOT NULL,                   -- yt:編號、gj:編號、雲端檔案編號、網頁檔案的名稱
  sync_id TEXT NOT NULL,
  lesson_id TEXT,                      -- 空白＝決定不要的（合併重複影片時移除的那一支）
  name TEXT NOT NULL DEFAULT '',       -- 自動取的名稱；和現在的標題不一樣＝有人改過
  at TEXT NOT NULL,
  PRIMARY KEY (course_id, ref)
) WITHOUT ROWID;
CREATE INDEX sync_items_sync ON sync_items(sync_id);
CREATE INDEX sync_items_lesson ON sync_items(lesson_id) WHERE lesson_id IS NOT NULL;

CREATE TABLE dups (                    -- 重複的影片：照樣上架，由杜杜龍決定留哪一邊
  id TEXT PRIMARY KEY,                 -- 兩筆教材的編號，小的在前，中間用 | 隔開
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  why TEXT NOT NULL,                   -- same 同一支／stills 畫面一樣／title 片長和標題一樣
  state TEXT NOT NULL DEFAULT 'open',  -- open 等決定／a、b 留那一邊／both 兩邊都留
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  by_id TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
CREATE INDEX dups_open ON dups(created_at) WHERE state = 'open';
