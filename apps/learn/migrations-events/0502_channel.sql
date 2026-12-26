-- Line雲端頻道：每一位看過哪些（推薦用）。一人一個檔案只有一列，90 天沒再看就清掉（負責：5 說）
CREATE TABLE channel_seen (
  member_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  sec REAL NOT NULL DEFAULT 0,         -- 停在上面最久的一次幾秒
  opened INTEGER NOT NULL DEFAULT 0,   -- 1＝有點進去看
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, file_id)
) WITHOUT ROWID;
CREATE INDEX channel_seen_at ON channel_seen(at);
