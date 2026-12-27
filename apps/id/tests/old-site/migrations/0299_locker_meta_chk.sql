-- 影片資訊自動補齊（杜杜龍 2026-12-20）：記住這個影片／音檔已經讀過目錄（長度、畫面大小、拍攝日期），讀不出來的也不會一直重試。
-- 取代原本「從新到舊的游標」：游標只往舊的走，游標之後新上傳的影片永遠補不到。
ALTER TABLE locker_items ADD COLUMN meta_chk INTEGER NOT NULL DEFAULT 0;
