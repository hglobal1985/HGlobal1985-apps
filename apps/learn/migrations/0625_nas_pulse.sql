-- NAS 每次同步時回報的現況（後台「NAS 影片庫」，杜杜龍 2027-01-02）。只會有一列。只新增，舊的程式照常能跑。
CREATE TABLE nas_pulse (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  at TEXT NOT NULL,
  now_json TEXT NOT NULL               -- packages/shared/src/nas.ts 的 NasPulse
);
-- 每一款 App 斷過幾次、多久（連續兩次沒有回答才算）。恢復的時候記一筆。
CREATE TABLE app_outages (
  app TEXT NOT NULL,
  since TEXT NOT NULL,
  until TEXT NOT NULL,
  PRIMARY KEY (app, since)
) WITHOUT ROWID;
