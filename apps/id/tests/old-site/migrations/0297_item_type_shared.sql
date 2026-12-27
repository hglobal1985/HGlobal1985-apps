-- 課程檔案下載與 LINE 雲頻道共用同一套分類與封面規則（杜杜龍 2026-12-19「兩邊的規則統一共用一套，不要設定二套」）。
-- 分類（影片／音檔／簡報／文件／圖片／其他）、連結先看內容、手動改類型、背景封面，改記在 locker_items（兩邊共用的表）：
--   ftype：手動或背景判斷出來的類型（NULL＝照副檔名算）；link_chk：連結判斷 0 還沒、1 好了、-1 失敗一次、-2 不再試；
--   ftype_lock：1＝手動指定過；cover_srv：沒有底層檔案庫的舊檔案自己的背景封面狀態（有底層檔案庫的仍記在 file_blobs.cover_srv）。
-- file_meta.link_chk／ftype_lock 不再使用（file_meta.ftype 仍跟著同步，給課程檔案下載清單篩選用）。
ALTER TABLE locker_items ADD COLUMN ftype TEXT;
ALTER TABLE locker_items ADD COLUMN link_chk INTEGER NOT NULL DEFAULT 1;
ALTER TABLE locker_items ADD COLUMN ftype_lock INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locker_items ADD COLUMN cover_srv INTEGER NOT NULL DEFAULT 0;
UPDATE locker_items SET
  ftype = (SELECT m.ftype FROM file_meta m WHERE m.item_id = locker_items.id),
  link_chk = COALESCE((SELECT m.link_chk FROM file_meta m WHERE m.item_id = locker_items.id), 1),
  ftype_lock = COALESCE((SELECT m.ftype_lock FROM file_meta m WHERE m.item_id = locker_items.id), 0)
WHERE owner_sub = 'fm-library' AND kind = 'link';
-- 會員的連結也交給背景判斷一次。
UPDATE locker_items SET link_chk = 0 WHERE kind = 'link' AND owner_sub != 'fm-library';
CREATE INDEX idx_locker_items_link_chk ON locker_items(link_chk) WHERE link_chk < 1;
-- 到期日功能移除（杜杜龍 2026-12-19「移除到期日功能」）：清掉已設的到期日，素材恢復原本的「誰看得到」。
UPDATE file_meta SET expire_on = '', expire_by = '', expire_told = '' WHERE expire_on != '';
