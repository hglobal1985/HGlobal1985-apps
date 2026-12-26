-- 每天的備份、還原、每月演練、從舊備份拿掉已經刪除的人。
-- 檔案在檔案桶 hglobal-id-files 的 backup/<編號>/（舊會員中心的在 backups/，不要混在一起），這裡只記有哪幾份、做到哪裡。
CREATE TABLE backups (
  id         TEXT PRIMARY KEY,                -- 2026-12-26；還原前自動存的 before-…
  at         TEXT NOT NULL,                   -- 什麼時候開始
  done_at    TEXT,                            -- 什麼時候做完；NULL＝還沒做完
  rows       INTEGER NOT NULL DEFAULT 0,      -- 一共幾筆
  bytes      INTEGER NOT NULL DEFAULT 0,      -- 壓縮後多大
  state_json TEXT NOT NULL DEFAULT '[]',      -- 每一張表有哪幾份檔案；做到一半也靠它接著做
  busy       TEXT,                            -- 現在這一輪最晚做到什麼時候；過了才可以換別輪接手
  tries      INTEGER NOT NULL DEFAULT 0,      -- 失敗過幾次
  note       TEXT NOT NULL DEFAULT ''         -- 失敗的原因
) WITHOUT ROWID;

CREATE TABLE restores (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('real','drill','scrub')), -- 真的還原、每月演練、從舊備份拿掉已經刪除的人
  backup_id  TEXT NOT NULL DEFAULT '',
  by_id      TEXT NOT NULL DEFAULT '',        -- 誰做的；自動的是空白
  at         TEXT NOT NULL,
  done_at    TEXT,
  ok         INTEGER,                         -- 1＝成功、0＝有問題、NULL＝還沒做完
  n          INTEGER NOT NULL DEFAULT 0,      -- 放回去幾筆；演練＝核對過幾筆；拿掉＝拿掉幾筆
  note       TEXT NOT NULL DEFAULT '',        -- 給人看的結果
  state_json TEXT NOT NULL DEFAULT '{}',      -- 要怎麼做、做到哪裡
  busy       TEXT,
  tries      INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX restores_kind ON restores (kind, at);
