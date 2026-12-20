-- 檔案總管第二階段之一（杜杜龍 2026-12-19 第五批）：素材到期日、觀看與下載統計、操作紀錄。規則見 docs/rules/file-manager.md「六之四」。
-- 到期日：台灣日期 YYYY-MM-DD，''＝不會到期。過了這一天，一般會員就看不到（清單與檔案頁都是），管理員照樣看得到；「誰看得到」的設定不變，延長日期就恢復。
ALTER TABLE file_meta ADD COLUMN expire_on TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_file_meta_expire ON file_meta(expire_on) WHERE expire_on != '';
-- 下載次數（總數）。觀看次數沿用 locker_items.views（檔案頁每打開一次加 1）。
ALTER TABLE file_meta ADD COLUMN downloads INTEGER NOT NULL DEFAULT 0;
-- 每天的次數（看「近 30 天」用；排程會刪掉 400 天以前的）。
CREATE TABLE file_stat_days (
  item_id TEXT NOT NULL,
  day TEXT NOT NULL,                     -- 台灣日期 YYYY-MM-DD
  views INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, day)
);
CREATE INDEX idx_file_stat_days_day ON file_stat_days(day);
-- 操作紀錄：誰在什麼時候對哪個檔案／資料夾做了什麼。只增不改；item_id＝檔案編號（資料夾的操作是 'folder:編號'）。
CREATE TABLE file_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',         -- 當下的檔名／資料夾名（檔案之後被永久刪除也看得懂）
  action TEXT NOT NULL,                  -- upload／link／rename／aud／brands／note／source／expire／version／revert／trash／restore／purge／move／folder_new／folder_edit／folder_del
  detail TEXT NOT NULL DEFAULT '',       -- 白話補充（例：改成「寰宇白金以上」）
  by_sub TEXT,
  by_name TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_file_log_item ON file_log(item_id, id DESC);
