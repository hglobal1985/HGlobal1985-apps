-- 會員最近一次打開課程頁的時間（杜杜龍 2026-12-10：「學習中的教材排序要依照我最近一次開啟他的時間排序」）。
-- 課程頁一打開就會送「點閱 +1」（POST /course-views），有登入的同時記在這裡；「學習中」的排序取「打開、播放、看完、開始學習」裡最新的那一個。
CREATE TABLE course_opens (
  member_sub TEXT NOT NULL,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (member_sub, course_id)
);
