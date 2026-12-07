-- 課程流水號（杜杜龍 2026-12-07）：沒有系列短網址、也沒有主辦中心的課程，網址一律 /course/編號（全站從 1 起，依建立先後）。
ALTER TABLE courses ADD COLUMN course_no INTEGER;
UPDATE courses SET course_no = (SELECT COUNT(*) FROM courses c2 WHERE c2.created_at < courses.created_at OR (c2.created_at = courses.created_at AND c2.id <= courses.id));
CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_course_no ON courses(course_no) WHERE course_no IS NOT NULL;
-- 系列的指導單位（杜杜龍 2026-12-07）：有設定時，同系列所有課程（新舊）的指導單位強制一致；空字串＝不管。
ALTER TABLE series_settings ADD COLUMN guidance_unit TEXT NOT NULL DEFAULT '';
