-- 刪除帳號（杜杜龍 2026-12-27）：馬上登出、名單和搜尋都沒有他；個人資料先鎖在這裡幾天（後台設定），這段時間用同一個登入方式回來就全部恢復，過了才真的清除。
-- deletions.state：waiting＝鎖著、還沒真的清除（due_at 是哪一刻清除）；done＝清除了；cancelled＝清除以前就回來了。

-- 鎖起來的資料：從名冊、保險箱拿掉的每一筆，原樣存一份。清除時整批刪掉。
CREATE TABLE held_rows (
  member_id TEXT NOT NULL,                             -- 誰刪除帳號
  db        TEXT NOT NULL CHECK (db IN ('roster', 'vault', 'note')), -- note＝回來時要用的說明（例：原本的配偶）
  tbl       TEXT NOT NULL,
  col       TEXT NOT NULL,                             -- 空的＝整筆拿掉的；有寫＝別人那一筆裡，只清空這一欄
  part      INTEGER NOT NULL,                          -- 一份放幾百筆，很多的分好幾份
  rows_json TEXT NOT NULL,
  PRIMARY KEY (member_id, db, tbl, col, part)
);

-- 登入記號：把每一種登入方式（LINE、Google、Apple）做成一段單向的字，看不出是誰、也算不回去。
-- 之後同一個 LINE／Google／Apple 再來，算出一樣的記號，才知道是同一個人，沿用原本的會員編號，以前的對話才接得回來。
CREATE TABLE login_marks (
  mark      TEXT PRIMARY KEY,                          -- 用伺服器的機密算出來的（auth/marks.ts）
  member_id TEXT NOT NULL,                             -- 原本的會員編號
  at        TEXT NOT NULL,                             -- 什麼時候刪除的（永久保存；要改成放幾年再看這一欄）
  off       INTEGER NOT NULL DEFAULT 0 CHECK (off IN (0, 1)), -- 1＝刪除時正在停用中：回來一樣是停用，不能靠刪除洗掉
  used_at   TEXT                                       -- 什麼時候用它回來的；又刪除就清空，可以再用
) WITHOUT ROWID;
CREATE INDEX login_marks_member ON login_marks (member_id);

-- 他什麼時候又回來了。空的＝還沒回來。
ALTER TABLE deletions ADD COLUMN back_at TEXT;
