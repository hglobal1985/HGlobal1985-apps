-- 搬家（舊網站 → 新網站）沒有搬過去的資料（負責：3 後台）：搬資料的程式（tools/move/lib/left.mjs）寫一次，杜杜龍處理好就打勾。
CREATE TABLE moved_left (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,                   -- row 某一筆、table 整份不搬、note 備註、at 哪一天搬的（name＝時間）
  what TEXT NOT NULL DEFAULT '',        -- 哪一種資料（課表、報名紀錄…）
  name TEXT NOT NULL DEFAULT '',        -- 哪一筆（課名、中心、會員）；沒有名字就是舊的編號
  why TEXT NOT NULL DEFAULT '',
  redo TEXT NOT NULL DEFAULT '',        -- 要去哪裡重設；空白＝不用處理
  done_at TEXT                          -- 處理好了
);
CREATE INDEX moved_left_kind ON moved_left(kind, id);
