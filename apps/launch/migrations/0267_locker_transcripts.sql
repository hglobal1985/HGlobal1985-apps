-- Line儲存櫃影片、音檔的 AI 逐字稿（杜杜龍 2026-12-16）。
-- 每個檔案一筆；每段約 1 分鐘另存一列（轉到一半停下，隔天從下一段接著做）。
CREATE TABLE locker_transcripts (
  item_id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  -- 誰的分鐘數（上傳者）
  member_sub TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  parts_total INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  tries INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_locker_transcripts_status ON locker_transcripts(status, updated_at);
CREATE TABLE locker_transcript_parts (
  item_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  minutes REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, part)
);
-- 每位會員每天（台灣日期）用掉的逐字稿分鐘數
CREATE TABLE transcribe_usage (
  member_sub TEXT NOT NULL,
  day TEXT NOT NULL,
  minutes REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (member_sub, day)
);
-- 特殊會員加碼：extra_min＝每天多幾分鐘；0＝不限量
CREATE TABLE transcribe_overrides (
  member_sub TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  extra_min INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  set_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
