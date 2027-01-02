-- 在行動大學刪掉的微信影片：NAS 要把檔案放進「垃圾桶」資料夾（杜杜龍 2027-01-02）。永久刪掉以後也要留著，不然 NAS 會當成新的又送來。只新增，舊的程式照常能跑。
CREATE TABLE nas_trash (
  film_id TEXT PRIMARY KEY,            -- NAS 上的影片編號（src_ref 去掉 nas:）
  at TEXT NOT NULL
) WITHOUT ROWID;
-- 在行動大學改過名字、說明、標籤的微信影片：NAS 下一輪來拿，寫回資料檔、改好檔名；兩邊一樣了就拿掉。
CREATE TABLE nas_edits (
  file_id TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;
