-- 檔案只存一份（杜杜龍 2026-12-21）：課程的教材檔案與附件改成直接用底層檔案庫（file_blobs）那一份，記下指紋 blob_hash。
-- 同一份內容可以被好幾個教材／附件共用，所以 r2_key 拿掉「不可重複」（重建資料表，資料原樣搬過去；沒有別的資料表指向這兩張表）。
-- 刪除時數過「沒有任何地方在用」才刪實體檔案（core/file-blobs.ts 的 REFS）。
CREATE TABLE lesson_attachments_new (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  r2_key TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  content_type TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'file' CHECK (kind IN ('file', 'link')),
  link_url TEXT,
  att_type TEXT NOT NULL DEFAULT 'file',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  blob_hash TEXT,
  CHECK ((kind = 'file' AND r2_key IS NOT NULL) OR (kind = 'link' AND link_url IS NOT NULL))
);
INSERT INTO lesson_attachments_new (id, lesson_id, course_id, name, r2_key, size, content_type, kind, link_url, att_type, created_by, created_at)
  SELECT id, lesson_id, course_id, name, r2_key, size, content_type, kind, link_url, att_type, created_by, created_at FROM lesson_attachments;
DROP TABLE lesson_attachments;
ALTER TABLE lesson_attachments_new RENAME TO lesson_attachments;
CREATE INDEX idx_lesson_attachments_lesson ON lesson_attachments(lesson_id, created_at);
CREATE INDEX idx_lesson_attachments_course ON lesson_attachments(course_id);
CREATE INDEX idx_lesson_attachments_key ON lesson_attachments(r2_key);
CREATE INDEX idx_lesson_attachments_blob ON lesson_attachments(blob_hash);

CREATE TABLE lesson_extras_new (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('file', 'link')),
  r2_key TEXT,
  link_url TEXT,
  att_type TEXT NOT NULL DEFAULT 'file',
  size INTEGER NOT NULL DEFAULT 0,
  content_type TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  blob_hash TEXT,
  CHECK ((kind = 'file' AND r2_key IS NOT NULL) OR (kind = 'link' AND link_url IS NOT NULL))
);
INSERT INTO lesson_extras_new (id, lesson_id, course_id, name, kind, r2_key, link_url, att_type, size, content_type, position, created_by, created_at)
  SELECT id, lesson_id, course_id, name, kind, r2_key, link_url, att_type, size, content_type, position, created_by, created_at FROM lesson_extras;
DROP TABLE lesson_extras;
ALTER TABLE lesson_extras_new RENAME TO lesson_extras;
CREATE INDEX idx_lesson_extras_lesson ON lesson_extras(lesson_id, position);
CREATE INDEX idx_lesson_extras_course ON lesson_extras(course_id);
CREATE INDEX idx_lesson_extras_key ON lesson_extras(r2_key);
CREATE INDEX idx_lesson_extras_blob ON lesson_extras(blob_hash);

-- 以前就存了兩份的舊檔：課程改指到檔案庫之後，原本那一份先留著記在這裡，由杜杜龍在後台決定要不要刪。
CREATE TABLE IF NOT EXISTS file_legacy (
  r2_key TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
