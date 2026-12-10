-- 留言板升級（杜杜龍 2026-12-10）：可以回覆別人的留言、編輯自己的留言、用 @ 標記分享者（被標記的人收到通知）。
-- parent_id：回覆哪一則（只有一層：回覆「回覆」時掛在同一則主留言底下）；edited_at：最後編輯時間；
-- mentions：這則留言標記到的分享者名字（JSON 陣列，存檔時比對資料庫裡的分享者名單；畫面用它把「@名字」標成連結）。
ALTER TABLE course_comments ADD COLUMN parent_id TEXT;
ALTER TABLE course_comments ADD COLUMN edited_at TEXT;
ALTER TABLE course_comments ADD COLUMN mentions TEXT NOT NULL DEFAULT '[]';
CREATE INDEX idx_course_comments_parent ON course_comments(parent_id);
