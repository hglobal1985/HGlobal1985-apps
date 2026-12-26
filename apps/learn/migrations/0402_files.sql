-- 檔案上傳、同一份內容只存一份（負責：4 編）

CREATE TABLE blobs (                   -- 指紋＝內容的 SHA-256
  hash TEXT PRIMARY KEY,
  key TEXT NOT NULL,                   -- 在儲存空間的哪裡（一律讀這一欄，不要自己組）
  thumb_key TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT '',
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX blobs_key ON blobs(key);

CREATE TABLE uploads (                 -- 上傳：傳到一半的可以接著傳；傳完的留七天（證明這個檔案真的是他傳的，才可以放進課程）
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL,
  key TEXT NOT NULL,                   -- 分段先傳到這裡
  upload_id TEXT NOT NULL DEFAULT '',  -- 分段上傳的代號
  part_bytes INTEGER NOT NULL DEFAULT 0,
  hash TEXT,                           -- 傳完才有
  created_at TEXT NOT NULL,
  done_at TEXT
) WITHOUT ROWID;
CREATE INDEX uploads_mine ON uploads(member_id, hash);
CREATE INDEX uploads_at ON uploads(created_at);
CREATE TABLE upload_parts (
  upload_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  etag TEXT NOT NULL,
  PRIMARY KEY (upload_id, part)
) WITHOUT ROWID;
