-- 手機通知、Email 的送達紀錄（負責：5 說）。推播留 14 天、信留 60 天；沒有內容，只有結果。
CREATE TABLE push_log (
  at TEXT NOT NULL,
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,                   -- notice／chat／bc（群發，只記失敗的）／test
  notice_id TEXT,
  device TEXT NOT NULL,
  vendor TEXT NOT NULL,
  result TEXT NOT NULL,                 -- ok／fail／gone
  status INTEGER NOT NULL,
  ms INTEGER NOT NULL
);
CREATE INDEX push_log_at ON push_log(at);
CREATE INDEX push_log_gone ON push_log(device) WHERE result = 'gone';
CREATE TABLE mail_log (
  at TEXT NOT NULL,
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,                   -- notice／digest／monthly
  result TEXT NOT NULL,                 -- ok／retry／fail
  n INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX mail_log_at ON mail_log(at);
