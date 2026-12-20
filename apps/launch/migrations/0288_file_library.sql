-- 檔案總管第一階段（杜杜龍 2026-12-19；規則見 docs/rules/file-manager.md）。
-- 三層：①底層檔案庫 file_blobs（同一份內容全站只存一份）②項目＝locker_items 裡 owner_sub = 'fm-library' 的列（和 LINE 雲頻道共用檔案頁、留言、讚、逐字稿）
-- ③引用 file_uses（哪裡在用）。另有品牌標籤、版本紀錄、回收桶、品牌訂閱、續傳紀錄。

-- ① 底層檔案庫：hash＝內容指紋（SHA-256）。有幾個地方在用＝locker_items.blob_hash＋file_versions＋file_trash 一起數，數到 0 才真的刪檔。
CREATE TABLE file_blobs (
  hash TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  thumb_key TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
ALTER TABLE locker_items ADD COLUMN blob_hash TEXT;
CREATE INDEX idx_locker_items_blob ON locker_items(blob_hash) WHERE blob_hash IS NOT NULL;
CREATE INDEX idx_locker_items_owner_time ON locker_items(owner_sub, created_at DESC, id);

-- ② 檔案總管項目的附加資料（一個項目一列）。
CREATE TABLE file_meta (
  item_id TEXT PRIMARY KEY,
  ftype TEXT NOT NULL DEFAULT 'doc',     -- video／audio／slide／doc／image／link（分類標籤用）
  aud TEXT NOT NULL DEFAULT 'members',   -- 誰看得到的分類：public／members／platinum／admin／custom（清單篩選與數量用，跟著 level 同步）
  ver INTEGER NOT NULL DEFAULT 1,        -- 目前是第幾版
  pages INTEGER NOT NULL DEFAULT 0,      -- 簡報／文件頁數（讀得到才有）
  note TEXT NOT NULL DEFAULT '',         -- 備註
  source TEXT NOT NULL DEFAULT '',       -- 來源（誰提供、哪裡來的）
  told INTEGER NOT NULL DEFAULT 0,       -- 已經通知過品牌訂閱者
  ver_by TEXT,                          -- 目前這一版是誰傳的、什麼時候傳的
  ver_name TEXT NOT NULL DEFAULT '',
  ver_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_file_meta_told ON file_meta(told) WHERE told = 0;

-- 品牌標籤（可複選）：每個項目至少一列，brand_id = ''＝未分類。sort_at＝項目的上傳時間（照品牌翻頁時直接走索引）。
CREATE TABLE file_brands (
  item_id TEXT NOT NULL,
  brand_id TEXT NOT NULL DEFAULT '',
  sort_at TEXT NOT NULL,
  PRIMARY KEY (item_id, brand_id)
);
CREATE INDEX idx_file_brands_brand ON file_brands(brand_id, sort_at DESC, item_id);

-- 版本紀錄：換新版時，舊的那一版搬到這裡（最多留 3 版，更舊的自動清掉）。
CREATE TABLE file_versions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  ver INTEGER NOT NULL,
  blob_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  by_sub TEXT,
  by_name TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL,             -- 這一版當初上傳的時間
  replaced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_file_versions_item ON file_versions(item_id, ver DESC);
CREATE INDEX idx_file_versions_blob ON file_versions(blob_hash);

-- 回收桶：刪除的項目整列搬到這裡（row＝locker_items 那一列的 JSON），30 天後自動清掉；期間可以還原（編號、留言、讚、逐字稿都還在）。
CREATE TABLE file_trash (
  item_id TEXT PRIMARY KEY,
  row TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  brands TEXT NOT NULL DEFAULT '',
  blob_hash TEXT,
  name TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  by_sub TEXT,
  by_name TEXT NOT NULL DEFAULT '',
  deleted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  purge_at TEXT NOT NULL
);
CREATE INDEX idx_file_trash_purge ON file_trash(purge_at);
CREATE INDEX idx_file_trash_blob ON file_trash(blob_hash);

-- ③ 哪裡在用：kind＝extra（課程附件）／attachment（舊附件）／lesson（教材聲音檔）；ref_id＝那一筆的編號。
CREATE TABLE file_uses (
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  course_id TEXT NOT NULL DEFAULT '',
  lesson_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (item_id, kind, ref_id)
);
CREATE INDEX idx_file_uses_ref ON file_uses(kind, ref_id);

-- 品牌訂閱：這個品牌有新素材就通知（同一天併成一則，只通知看得到的檔案）。
CREATE TABLE brand_subs (
  brand_id TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (brand_id, member_sub)
);
CREATE INDEX idx_brand_subs_member ON brand_subs(member_sub);

-- 分段續傳：一個人、一個內容指紋一筆；每傳完一段記一列，斷線或換裝置都能從沒傳完的那一段接著傳。
CREATE TABLE file_uploads (
  id TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunk INTEGER NOT NULL,
  mime TEXT NOT NULL DEFAULT '',
  by_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (hash, by_sub)
);
CREATE TABLE file_upload_parts (
  upload_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  etag TEXT NOT NULL,
  PRIMARY KEY (upload_id, part)
);

-- 舊檔盤點：課程附件、教材聲音檔逐一算指紋、登記進檔案總管（每筆只處理一次；失敗的記原因，可以再試）。
CREATE TABLE file_scan (
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  status TEXT NOT NULL,                  -- done／dup（內容和別的檔案一樣，併成同一個）／fail
  hash TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (kind, ref_id)
);
