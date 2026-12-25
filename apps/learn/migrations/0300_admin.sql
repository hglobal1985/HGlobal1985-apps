-- 管理中心（負責：3 後台）。

-- 後台設定改過哪些。同一次儲存的幾項用同一個編號；value_json＝改完的樣子，按「還原到這一版」就放回去。
-- 第一次改的時候會多記一筆 at='' 的「原本的設定」。每一項只留最近 200 次。
CREATE TABLE setting_log (
  key TEXT NOT NULL,
  at TEXT NOT NULL,
  id TEXT NOT NULL,
  by_id TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',        -- 一句話：改了什麼
  value_json TEXT NOT NULL,
  PRIMARY KEY (key, at, id)
) WITHOUT ROWID;

-- 常用的後台頁：跟著帳號走，換手機也記得。
CREATE TABLE page_uses (
  member_id TEXT NOT NULL,
  code TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  last_at TEXT NOT NULL,
  PRIMARY KEY (member_id, code)
) WITHOUT ROWID;
