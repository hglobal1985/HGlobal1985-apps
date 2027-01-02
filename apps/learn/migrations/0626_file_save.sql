-- 直接放進課程檔案下載的檔案（含 NAS 影片）可以自己設「誰可以下載」（杜杜龍 2027-01-02）。空白＝照預設。
ALTER TABLE locker_files ADD COLUMN save_who TEXT NOT NULL DEFAULT '';
