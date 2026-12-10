-- 教材附件（杜杜龍 2026-12-10）：在教材設定面板「新增附件」，一堂教材可以有好幾個附件（上傳檔案或網址），和那堂教材綁定。
-- 和 lesson_attachments 分開存：lesson_attachments 是「連結／檔案教材本身」（一堂一條，很多判斷靠它），這裡是教材額外帶的附件。
-- 前台：列表在教材文字下方顯示附件類型小圖示（點了下載或開新網頁），也同步列在「附件」分類標籤。
CREATE TABLE lesson_extras (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('file', 'link')),
  r2_key TEXT UNIQUE,
  link_url TEXT,
  att_type TEXT NOT NULL DEFAULT 'file',
  size INTEGER NOT NULL DEFAULT 0,
  content_type TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((kind = 'file' AND r2_key IS NOT NULL) OR (kind = 'link' AND link_url IS NOT NULL))
);
CREATE INDEX idx_lesson_extras_lesson ON lesson_extras(lesson_id, position);
CREATE INDEX idx_lesson_extras_course ON lesson_extras(course_id);
