-- 「營之有道」（ccmkjtfs）的教材併入「安麗事業 Amway Business」（cbbcqhzfq6），成為它的第一個區塊「營之有道」，
-- 再移除原本的營之有道卡（杜杜龍 2026-12-14，做法同 0083）。任一門課不存在（本機、測試資料庫）整段是空操作。
CREATE TABLE _m (ok INTEGER);
INSERT INTO _m SELECT 1 WHERE EXISTS (SELECT 1 FROM courses WHERE id = 'ccmkjtfs') AND EXISTS (SELECT 1 FROM courses WHERE id = 'cbbcqhzfq6');
-- 目標課程原本的區塊與教材往後挪，空出最前面的位置
UPDATE lessons SET position = position + 100000 WHERE course_id = 'cbbcqhzfq6' AND EXISTS (SELECT 1 FROM _m);
INSERT INTO lessons (id, course_id, position, title, kind, categories, in_sheet, media_type, cover_key, art_version)
SELECT 'blk-ccmkjtfs', 'cbbcqhzfq6', 1, '營之有道', 'section', '', 1, 'demo', c.cover_key, c.art_version FROM courses c WHERE c.id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE lessons SET course_id = 'cbbcqhzfq6', position = position + 1 WHERE course_id = 'ccmkjtfs' AND kind <> 'section' AND EXISTS (SELECT 1 FROM _m);
CREATE TABLE _ord AS SELECT id, ROW_NUMBER() OVER (ORDER BY position) AS rn FROM lessons WHERE course_id = 'cbbcqhzfq6' AND EXISTS (SELECT 1 FROM _m);
UPDATE lessons SET position = (SELECT rn FROM _ord WHERE _ord.id = lessons.id) WHERE id IN (SELECT id FROM _ord);
DROP TABLE _ord;
-- 學習進度、觀看紀錄、附件、留言跟著教材搬過去
UPDATE lesson_progress SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE lesson_watch SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE lesson_attachments SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE course_comments SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE OR IGNORE learning_started SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
DELETE FROM learning_started WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE OR IGNORE course_opens SET course_id = 'cbbcqhzfq6' WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
DELETE FROM course_opens WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
-- 教材分享編號是每門課自己的流水號：舊的刪掉，在新課程裡分享時自動重新編號
DELETE FROM lesson_share_nos WHERE course_id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
-- 移除原本的營之有道卡（已沒有教材、沒有人報名）
DELETE FROM page_views WHERE kind = 'course' AND key = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
DELETE FROM courses WHERE id = 'ccmkjtfs' AND EXISTS (SELECT 1 FROM _m);
UPDATE courses SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 'cbbcqhzfq6' AND EXISTS (SELECT 1 FROM _m);
DROP TABLE _m;
