-- 留言與讚以「每一筆教材」為單位（杜杜龍 2026-12-23，規則見 docs/rules/comments.md「以教材為單位」）。

-- 「同一支影片、同一段起訖秒數」的教材算同一筆：share_key 相同＝共用留言與讚。由資料庫自己算（改影片或秒數會自動跟著變），不必另外維護。
-- 沒有影音來源的教材（檔案、連結）與區塊標題用自己的編號，永遠只有自己一筆。
ALTER TABLE lessons ADD COLUMN share_key TEXT GENERATED ALWAYS AS (
  CASE WHEN kind <> 'section' AND media_type <> 'demo' AND COALESCE(media_ref, '') <> ''
    THEN media_type || ':' || media_ref || ':' || COALESCE(start_seconds, 0) || ':' || COALESCE(end_seconds, 0)
    ELSE id END
) VIRTUAL;
CREATE INDEX idx_lessons_share_key ON lessons(share_key);

-- 留言當下播到影片的第幾秒（影片原始秒數）；置頂（每一筆教材最多一則主留言）。
ALTER TABLE course_comments ADD COLUMN at_sec INTEGER;
ALTER TABLE course_comments ADD COLUMN pinned_at TEXT;
ALTER TABLE course_comments ADD COLUMN pinned_by TEXT;
CREATE INDEX idx_course_comments_lesson ON course_comments(lesson_id, created_at);

-- 回覆一律跟著主留言的教材（以前回覆會記成「回覆當下正在播的那一支」）。
UPDATE course_comments SET lesson_id = (SELECT p.lesson_id FROM course_comments p WHERE p.id = course_comments.parent_id)
WHERE parent_id IS NOT NULL AND EXISTS (SELECT 1 FROM course_comments p WHERE p.id = course_comments.parent_id AND p.lesson_id IS NOT course_comments.lesson_id);

-- 同一支影片放在好幾個地方、刪掉其中一個時：留言與讚搬到還留著的那一筆，不會跟著不見（刪教材的地方有好幾處，由資料庫統一處理）。
CREATE TRIGGER lessons_keep_shared BEFORE DELETE ON lessons
WHEN EXISTS (SELECT 1 FROM lessons z WHERE z.share_key = OLD.share_key AND z.id <> OLD.id)
BEGIN
  UPDATE OR IGNORE lesson_likes SET lesson_id = (SELECT z.id FROM lessons z WHERE z.share_key = OLD.share_key AND z.id <> OLD.id ORDER BY z.id LIMIT 1) WHERE lesson_id = OLD.id;
  INSERT INTO lesson_guest_likes (lesson_id, n)
    SELECT (SELECT z.id FROM lessons z WHERE z.share_key = OLD.share_key AND z.id <> OLD.id ORDER BY z.id LIMIT 1), g.n FROM lesson_guest_likes g WHERE g.lesson_id = OLD.id AND g.n > 0
    ON CONFLICT(lesson_id) DO UPDATE SET n = n + excluded.n;
  DELETE FROM lesson_likes WHERE lesson_id = OLD.id;
  DELETE FROM lesson_guest_likes WHERE lesson_id = OLD.id;
  UPDATE course_comments SET
    course_id = (SELECT z.course_id FROM lessons z WHERE z.share_key = OLD.share_key AND z.id <> OLD.id ORDER BY z.id LIMIT 1),
    lesson_id = (SELECT z.id FROM lessons z WHERE z.share_key = OLD.share_key AND z.id <> OLD.id ORDER BY z.id LIMIT 1)
  WHERE lesson_id = OLD.id;
END;
