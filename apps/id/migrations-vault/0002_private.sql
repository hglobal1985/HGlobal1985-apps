-- 個人資料、合併與刪除、跨兩個資料庫的待辦、維運紀錄。

-- 只有本人看得到的欄位：電話、生日、聯絡信箱。要不要給別人看，記在名冊的 field_shown；沒有打開就不給。
CREATE TABLE private_values (
  member_id  TEXT NOT NULL,
  key        TEXT NOT NULL CHECK (key IN ('phone', 'birthday', 'contact_email')),
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  app        TEXT,
  PRIMARY KEY (member_id, key)
) WITHOUT ROWID;
-- 上面三欄改之前是什麼：只留 30 天，改錯可以退回。
CREATE TABLE private_changes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  batch      TEXT NOT NULL,                            -- 和名冊 changes 的批號相同
  member_id  TEXT NOT NULL,
  key        TEXT NOT NULL,
  old        TEXT,
  new        TEXT,
  by_id      TEXT,
  at         TEXT NOT NULL,
  undone_at  TEXT
);
CREATE INDEX private_changes_member ON private_changes (member_id, id);
CREATE INDEX private_changes_batch ON private_changes (batch);
CREATE INDEX private_changes_at ON private_changes (at);
-- 誰看過別人的電話、生日、信箱（只給內部查，萬一外洩時查得出影響到誰）。
CREATE TABLE access_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  TEXT NOT NULL,                            -- 被看的人
  by_id      TEXT,                                     -- 看的人；App 自己查的是 null
  app        TEXT,
  what       TEXT NOT NULL,                            -- 看了哪幾欄
  why        TEXT,
  at         TEXT NOT NULL
);
CREATE INDEX access_log_member ON access_log (member_id, id);
CREATE INDEX access_log_at ON access_log (at);
-- 看過哪一版的說明。
CREATE TABLE consents (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  doc        TEXT NOT NULL,
  ver        TEXT NOT NULL,
  what       TEXT NOT NULL,                            -- seen 看過、agree 同意、withdraw 收回
  at         TEXT NOT NULL,
  app        TEXT
);
CREATE INDEX consents_member ON consents (member_id, doc);

-- 合併：dropped 併進 kept。7 天內可以拆回，搬動和刪掉的每一筆留底 30 天。
CREATE TABLE merges (
  id         TEXT PRIMARY KEY,
  kept       TEXT NOT NULL,
  dropped    TEXT NOT NULL,
  takes_json TEXT NOT NULL DEFAULT '{}',               -- 哪些欄位用 dropped 的
  at         TEXT NOT NULL,
  by_id      TEXT,
  undone_at  TEXT,
  undone_by  TEXT
);
CREATE INDEX merges_kept ON merges (kept);
CREATE INDEX merges_dropped ON merges (dropped);
CREATE INDEX merges_at ON merges (at);
CREATE TABLE merge_rows (
  merge     TEXT NOT NULL,
  pos       INTEGER NOT NULL,
  db        TEXT NOT NULL CHECK (db IN ('roster', 'vault')),
  tbl       TEXT NOT NULL,
  key_json  TEXT NOT NULL,                             -- 哪一筆（主鍵）
  old_json  TEXT,                                      -- 合併前的樣子；null＝合併時新增的
  new_json  TEXT,                                      -- 合併後的樣子；null＝合併時刪掉的。拆回時，之後又改過的不動
  PRIMARY KEY (merge, pos)
) WITHOUT ROWID;

-- 刪除帳號：這份名單另外留一份在備份裡，還原以後照著再刪一次，刪掉的人才不會又跑回來。
CREATE TABLE deletions (
  id         TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  state      TEXT NOT NULL CHECK (state IN ('waiting', 'done', 'cancelled')),
  at         TEXT NOT NULL,
  due_at     TEXT NOT NULL,                            -- 什麼時候真的刪
  done_at    TEXT,
  by_id      TEXT,                                     -- 誰按的；null＝系統
  app        TEXT,
  scrubbed_at TEXT,                                    -- 什麼時候也從舊的備份檔裡拿掉了
  old_at     TEXT                                      -- 什麼時候也從封存的舊會員中心資料庫清掉了
);
CREATE INDEX deletions_member ON deletions (member_id);
CREATE INDEX deletions_due ON deletions (state, due_at);

-- 兩個資料庫要一起改時：先在這裡寫下「名冊還要做什麼」，做完才刪掉。中間斷掉，排程會接著做完。
CREATE TABLE outbox (
  id         TEXT PRIMARY KEY,
  what       TEXT NOT NULL,
  work_json  TEXT NOT NULL,                            -- 要在名冊做的每一句
  at         TEXT NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  error      TEXT
);
CREATE INDEX outbox_at ON outbox (at);

-- 排程做到哪、結果如何。
CREATE TABLE job_runs (
  name       TEXT NOT NULL,
  slot       TEXT NOT NULL,                            -- 哪一天、哪一週、哪一個月的那一次
  state      TEXT NOT NULL CHECK (state IN ('doing', 'ok', 'failed')),
  at         TEXT NOT NULL,
  done_at    TEXT,
  note_json  TEXT,
  PRIMARY KEY (name, slot)
) WITHOUT ROWID;
CREATE INDEX job_runs_at ON job_runs (at);
-- 錯誤次數（App 回報的和自己的），只有代碼和版本，沒有個資。
CREATE TABLE error_counts (
  app     TEXT NOT NULL,
  day     TEXT NOT NULL,
  kind    TEXT NOT NULL,
  page    TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app, day, kind, page, version)
) WITHOUT ROWID;
CREATE INDEX error_counts_day ON error_counts (day);
-- 登入成功幾次、失敗幾次（看大門有沒有壞；只有數字）。
CREATE TABLE login_counts (
  hour  TEXT NOT NULL,                                 -- 例 2026-12-25T08
  what  TEXT NOT NULL,                                 -- 例 line.ok、google.cancel
  n     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, what)
) WITHOUT ROWID;
-- 定時看看每個網站是不是活著。
CREATE TABLE site_checks (
  url       TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  state     TEXT NOT NULL CHECK (state IN ('up', 'down')),
  fails     INTEGER NOT NULL DEFAULT 0,
  at        TEXT NOT NULL,
  since     TEXT,
  note      TEXT
);
