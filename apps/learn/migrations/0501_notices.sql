-- 通知、手機推播、Email（負責：5 說）。notices 那一張在 0001_core.sql。

-- 等著推播的：push_at＝最早什麼時候可以送（晚上收到的一般通知，會改成明天早上），到時間才會被讀到。
DROP INDEX notices_push;
CREATE INDEX notices_push ON notices(push_at) WHERE push_state = 'wait';
-- 等著寄信的：只有「重要」的幾種會被查。
CREATE INDEX notices_mail ON notices(type, created_at) WHERE mailed_at IS NULL AND read_at IS NULL;
-- 還沒讀的有幾則：App 開著時每分鐘問一次，不可以每次把 90 天的通知讀一遍。
CREATE INDEX notices_unread ON notices(member_id, created_at) WHERE read_at IS NULL;

-- 開了手機通知的裝置。endpoint 和兩把鑰匙是手機給的，一個字都不能變。
CREATE TABLE push_devices (
  endpoint TEXT PRIMARY KEY,
  id TEXT NOT NULL,                     -- 推播網址的雜湊前 16 碼：畫面、紀錄都用它，不給推播網址本身
  member_id TEXT NOT NULL,              -- 現在登入的人；換帳號登入會跟著換
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT NOT NULL DEFAULT '',
  fails INTEGER NOT NULL DEFAULT 0,     -- 連續失敗幾次；20 次就不再嘗試
  ok_at TEXT,                           -- 最近一次真的送達
  seen_at TEXT,                         -- 最近一次打開 App 重新登記
  created_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX push_devices_member ON push_devices(member_id);
CREATE UNIQUE INDEX push_devices_id ON push_devices(id);

-- 會員自己的收信設定。token＝信裡退訂連結的亂數（寄出去的信一直有效，不可以換）。
CREATE TABLE mail_prefs (
  member_id TEXT PRIMARY KEY,
  important INTEGER NOT NULL DEFAULT 1,
  monthly INTEGER NOT NULL DEFAULT 1,
  token TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX mail_prefs_token ON mail_prefs(token);

-- 每月學習報告：一個人一個月只有一列，只會寄一封。
CREATE TABLE monthly_reports (
  month TEXT NOT NULL,                  -- 報告的是哪個月 YYYY-MM
  member_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'wait',   -- wait 等著寄／sent 寄了／skip 沒信箱或關掉了／fail 寄不到
  tries INTEGER NOT NULL DEFAULT 0,
  next_at TEXT NOT NULL,
  sent_at TEXT,
  back_at TEXT,                         -- 第一次從信裡點回來
  stats_json TEXT NOT NULL DEFAULT '{}', -- 這個月的數字，下個月拿來比
  PRIMARY KEY (month, member_id)
) WITHOUT ROWID;
CREATE INDEX monthly_reports_wait ON monthly_reports(next_at) WHERE state = 'wait';
CREATE INDEX monthly_reports_member ON monthly_reports(member_id);

-- 早上的待辦提醒：同一批三天內不再提醒。
CREATE TABLE todo_reminds (
  member_id TEXT PRIMARY KEY,
  items_json TEXT NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;

-- 發送紀錄：誰在什麼時候通知了多少人（不發「已送出」的通知給自己，要看來這裡看）。
CREATE TABLE notice_sends (
  id TEXT PRIMARY KEY,
  by_id TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  sent INTEGER NOT NULL,
  more INTEGER NOT NULL DEFAULT 0,      -- 6 小時內又發了幾次（併在同一筆）
  at TEXT NOT NULL
);
CREATE INDEX notice_sends_at ON notice_sends(at);
CREATE INDEX notice_sends_by ON notice_sends(by_id, at);

-- 主動提醒：每一種查到幾筆、要不要通知（owner_watch），哪幾筆已經講過了（owner_alerts），剛發生的失敗累計幾次（owner_incidents）。
CREATE TABLE owner_watch (
  kind TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  off INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT,
  notified_at TEXT
) WITHOUT ROWID;
CREATE TABLE owner_alerts (
  kind TEXT NOT NULL,
  k TEXT NOT NULL,
  at TEXT NOT NULL,
  seen_at TEXT NOT NULL,                -- 最後一次還在的時間；額度、失敗消失超過一天又發生，才算新的
  PRIMARY KEY (kind, k)
) WITHOUT ROWID;
CREATE TABLE owner_incidents (
  kind TEXT PRIMARY KEY,
  note TEXT NOT NULL,
  n INTEGER NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;

-- 一天只做一次的事（早上的提醒、課表提醒、明天開課）：先佔住再做。
CREATE TABLE day_marks (
  name TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (name, day)
) WITHOUT ROWID;
