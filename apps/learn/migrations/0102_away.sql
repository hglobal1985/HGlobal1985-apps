-- 刪除帳號、還在可以回來的期限內的人（正本在會員中心）：資料都還在，但別人看不到他的留言、清單、雲端檔案，也不送通知給他。
-- 期限內回來就拿掉這一列，全部恢復；期限到了會員中心會說「永久清除」，那時才真的刪掉他的資料。
CREATE TABLE away (
  member_id TEXT PRIMARY KEY,
  at TEXT NOT NULL                       -- 什麼時候刪除的
) WITHOUT ROWID;
