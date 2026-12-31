-- 中心相簿裡可以再開一本一本的相簿；每一張照片有自己的名稱、誰看得到（杜杜龍 2026-12-31：比照 LINE 雲頻道的工具列）
CREATE TABLE center_albums (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  title TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'all',     -- 之後放進來的照片誰看得到；改這裡時裡面的照片一起改
  pos REAL NOT NULL DEFAULT 0,
  by_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX center_albums_unit ON center_albums(unit_id, pos);
ALTER TABLE photos ADD COLUMN album_id TEXT;                       -- 放在中心的哪一本相簿；NULL＝還沒放進去
ALTER TABLE photos ADD COLUMN title TEXT NOT NULL DEFAULT '';      -- 自己取的名稱
ALTER TABLE photos ADD COLUMN scope TEXT NOT NULL DEFAULT 'all';   -- 誰看得到（判斷在 gate.ts 的 gateCenterFile）
INSERT INTO versions (k, n) VALUES ('centers', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1;
