-- 教材分享網址的永久編號（杜杜龍 2026-12-11）：每門課裡的每個教材一個固定數字（網址 ?數字），
-- 順序改變不會變；教材刪除後這筆保留（號碼佔用、不再給別的教材），所以不跟著 lessons 串聯刪除。
-- 連結區塊借來的教材也在「顯示它的那門課」各自編號（course_id＝顯示的課程）。
CREATE TABLE IF NOT EXISTS lesson_share_nos (
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  no INTEGER NOT NULL CHECK (no > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (course_id, no),
  UNIQUE (course_id, lesson_id)
);
