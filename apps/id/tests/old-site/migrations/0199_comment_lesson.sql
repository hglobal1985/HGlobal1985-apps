-- 留言附上影片（杜杜龍 2026-12-10）：留言當下正在播放（或播到一半暫停）的那一堂。
-- 畫面在留言下方用小字顯示這一堂的名稱，點了冒出確認鈕，按了跳到課程頁的那一堂（金框高光）。
-- 那一堂被刪掉時就不顯示（讀取時 JOIN lessons，查不到就沒有）。
ALTER TABLE course_comments ADD COLUMN lesson_id TEXT;
