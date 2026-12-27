-- 新增清單的兩個開關（杜杜龍 2026-12-27）：也放進「課程檔案下載」、把 Google 雲端的原始檔案搬進行動大學。
ALTER TABLE courses ADD COLUMN in_depot INTEGER NOT NULL DEFAULT 0;  -- 1＝這一張裡面的檔案和文件連結也列在「課程檔案下載」，放進同名的資料夾
ALTER TABLE courses ADD COLUMN own_files INTEGER NOT NULL DEFAULT 0; -- 1＝Google 雲端的原始檔案存一份進來；0＝維持連結
-- 正在搬、搬不動的原始檔案：每一個最多試三次。搬好的就刪掉這一列（檔案本身寫在 attachments）。
CREATE TABLE file_moves (
  id TEXT PRIMARY KEY,               -- 教材檔案編號（attachments.id）
  course_id TEXT NOT NULL,
  url TEXT NOT NULL,                 -- 原本的網址；網址換了就重新算次數
  tries INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',     -- 搬不動的原因
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX file_moves_course ON file_moves (course_id);
