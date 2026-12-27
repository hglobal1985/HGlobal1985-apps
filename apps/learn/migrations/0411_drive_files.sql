-- Google 雲端的檔案真正多大（杜杜龍 2026-12-27：「要顯示真實的檔案大小」）。連結只存網址，大小另外記在這裡；同一個檔案放在好幾張卡只問一次。
CREATE TABLE drive_files (
  id TEXT PRIMARY KEY,               -- Google 雲端的檔案編號
  kind TEXT NOT NULL,                -- file＝真的檔案；online＝線上文件（沒有檔案大小）；shut＝沒有開放，問不到；wait＝Google 當時沒回答，還要再問
  bytes INTEGER NOT NULL DEFAULT 0,
  tries INTEGER NOT NULL DEFAULT 0,  -- 沒回答過幾次；三次就不再問
  at TEXT NOT NULL
) WITHOUT ROWID;
