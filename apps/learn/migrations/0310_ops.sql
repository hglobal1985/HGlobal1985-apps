-- 網站健康、上線的版本（負責：3 後台）。
-- 標示處理過的錯誤：同一種錯誤在這個時間之後又發生，就會再出現。
CREATE TABLE error_marks (
  sig TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  by_id TEXT NOT NULL
) WITHOUT ROWID;
-- 每一款 App、會員中心、名冊現在好不好（每 5 分鐘問一次）。
CREATE TABLE app_checks (
  app TEXT PRIMARY KEY,                 -- learn／homework／join／id／roster
  ok INTEGER NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  ver TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',        -- 沒有回答的原因
  bad INTEGER NOT NULL DEFAULT 0,       -- 連續幾次沒有回答
  since TEXT NOT NULL,                  -- 現在這個樣子從什麼時候開始
  at TEXT NOT NULL
) WITHOUT ROWID;
-- 上線過的版本：程式自己登記，新版壞了才知道要換回哪一版。
CREATE TABLE releases (
  id TEXT PRIMARY KEY,                  -- Cloudflare 的版本編號
  sha TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',        -- 這一版改了什麼
  at TEXT NOT NULL,                     -- 第一次上線
  live INTEGER NOT NULL DEFAULT 0,      -- 1＝現在用的是這一版
  prev_id TEXT NOT NULL DEFAULT '',     -- 上線時換掉的是哪一版
  bad TEXT NOT NULL DEFAULT ''          -- 壞掉、已經換掉的原因
) WITHOUT ROWID;
