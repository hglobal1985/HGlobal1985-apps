-- 「完整版課程影片」統一改稱「完整版影片」（杜杜龍 2026-12-06）：把已存在的那一列（lessons.is_full=1）名稱一起改掉。
UPDATE lessons SET title = REPLACE(title, '完整版課程影片', '完整版影片') WHERE is_full = 1 AND title LIKE '%完整版課程影片%';
