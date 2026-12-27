-- 登入帳號帶來的大頭照，是不是 Google 自動產生的「一個底色加名字」（那不算大頭照，杜杜龍 2026-12-27）。
CREATE TABLE plain_avatars (
  url TEXT PRIMARY KEY,          -- 會員中心的圖片網址；換了照片網址就不同，會重新看一次
  plain INTEGER NOT NULL,        -- 1＝自動產生的
  at TEXT NOT NULL
) WITHOUT ROWID;
