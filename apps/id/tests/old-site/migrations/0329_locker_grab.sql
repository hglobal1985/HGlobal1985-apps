-- 視頻號連結自動下載成影片（杜杜龍 2026-12-22）：貼上的連結先存成連結，背景請繁星捕手下載成 MP4，好了就在同一個項目上換成影片（編號、分享網址不變）。
-- grab：空白＝不用下載；wait 等著下載；work 下載中；done 已換成影片（url 留著原本的連結，用來判斷重複）；fail 沒有成功（grab_note 寫原因）。
ALTER TABLE locker_items ADD COLUMN grab TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_items ADD COLUMN grab_note TEXT NOT NULL DEFAULT '';
ALTER TABLE locker_items ADD COLUMN grab_at TEXT;
ALTER TABLE locker_items ADD COLUMN grab_tries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_locker_items_grab ON locker_items(grab, grab_at) WHERE grab IN ('wait', 'work');
