-- 每天的備份、還原、每月演練（負責：3 後台）。檔案在 R2 的 backup/<編號>/，這裡只記有哪幾份、做到哪裡。
CREATE TABLE backups (
  id TEXT PRIMARY KEY,                 -- 2026-12-25；自己按的 2026-12-25-1530；還原前自動存的 before-…
  at TEXT NOT NULL,                    -- 什麼時候開始
  done_at TEXT,                        -- 什麼時候做完；NULL＝還沒做完
  rows INTEGER NOT NULL DEFAULT 0,     -- 一共幾筆
  bytes INTEGER NOT NULL DEFAULT 0,    -- 壓縮後多大
  state_json TEXT NOT NULL DEFAULT '[]' -- 每一張表有哪幾份檔案；做到一半也靠它接著做
) WITHOUT ROWID;
CREATE TABLE restores (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- real＝真的還原、drill＝每月演練（還原到暫時的地方，比對完就刪掉）
  backup_id TEXT NOT NULL,
  by_id TEXT NOT NULL DEFAULT '',      -- 誰按的；自動的是空白
  at TEXT NOT NULL,
  done_at TEXT,
  ok INTEGER,                          -- 1＝成功、0＝有問題、NULL＝還在做
  n INTEGER NOT NULL DEFAULT 0,        -- 放回去幾筆；演練＝核對過幾筆
  note TEXT NOT NULL DEFAULT '',       -- 給人看的結果
  state_json TEXT NOT NULL DEFAULT '{}' -- 做到哪裡
) WITHOUT ROWID;
CREATE INDEX restores_kind ON restores(kind, at);
