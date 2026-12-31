-- 附件的資格分成兩種（杜杜龍 2026-12-31）：預覽（在網站上打開來看）和下載原始檔，課程可以設，單一個檔案也可以另外設。
-- 空白＝照上一層的：檔案照課程；課程的預覽＝看得到課就可以、下載＝照全站預設。
ALTER TABLE courses ADD COLUMN look_who TEXT NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN look_who TEXT NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN save_who TEXT NOT NULL DEFAULT '';
-- 舊網站不認得影片檔，種類記成「檔案」，所以按了不會播。新放進來的本來就對，只修搬過來的這些。
UPDATE attachments SET type = 'video' WHERE type = 'file' AND content_type LIKE 'video/%';
UPDATE attachments SET type = 'audio' WHERE type = 'file' AND content_type LIKE 'audio/%';
INSERT INTO versions (k, n) VALUES ('catalog', 1) ON CONFLICT(k) DO UPDATE SET n = n + 1;
