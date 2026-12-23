-- 通知送達重做（杜杜龍 2026-12-23「經常沒有跳出來通知」）。全部只增加，不改舊欄位：預覽版與正式版可以同時用。
-- notifications.pushed：0＝還沒推、1＝推完（或不用推）、2＝正在推（push_at 起算 2 分鐘沒推完就重新推）。
ALTER TABLE notifications ADD COLUMN push_at TEXT;
ALTER TABLE notifications ADD COLUMN push_try INTEGER NOT NULL DEFAULT 0;
-- 只收「還沒推完」的列：每分鐘檢查一次也只掃這幾列，不必掃整張通知表。
CREATE INDEX IF NOT EXISTS idx_notifications_push ON notifications(created_at) WHERE pushed <> 1;

-- 每支裝置最近一次真的送達、最近一次打開 App 重新登記的時間（通知設定頁「我的裝置」、判斷是不是已經收不到）。
ALTER TABLE push_subscriptions ADD COLUMN last_ok_at TEXT;
ALTER TABLE push_subscriptions ADD COLUMN seen_at TEXT;

-- 手機通知送達紀錄（保存 14 天）：以前送沒送到完全沒有紀錄，收不到也查不出原因。不存通知內容。
CREATE TABLE IF NOT EXISTS push_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  -- notice 站內通知｜chat 聊天｜bc 群發｜test 測試
  kind TEXT NOT NULL,
  notice_id TEXT,
  -- 裝置代號（推播網址的雜湊）：知道哪一支失效了，那支裝置下次打開 App 就換一個新的登記
  device TEXT,
  -- apple｜google｜mozilla｜windows｜other
  vendor TEXT NOT NULL DEFAULT 'other',
  -- ok 送達推播服務｜gone 裝置已失效（已移除）｜fail 失敗
  result TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_log_at ON push_log(at);
CREATE INDEX IF NOT EXISTS idx_push_log_member ON push_log(member_sub, at);
CREATE INDEX IF NOT EXISTS idx_push_log_gone ON push_log(device) WHERE result = 'gone';

-- 寄信紀錄（保存 60 天）：同一個人一小時最多一封、後台看得到這個月寄了幾封。不存信箱、不存內容。
CREATE TABLE IF NOT EXISTS mail_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  -- notice 重要通知｜task 待辦｜digest 每日摘要｜monthly 每月學習報告
  kind TEXT NOT NULL,
  -- ok 已寄出｜retry 暫時失敗（之後再寄）｜fail 寄不出去（例如信箱不存在）
  result TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_mail_log_member ON mail_log(member_sub, at);
CREATE INDEX IF NOT EXISTS idx_mail_log_at ON mail_log(at);

-- 待辦提醒：上次提醒了哪些件（同一件三天內不再提醒）。
CREATE TABLE IF NOT EXISTS task_remind (
  member_sub TEXT PRIMARY KEY,
  items TEXT NOT NULL DEFAULT '[]',
  at TEXT NOT NULL
);

-- 會員的信件偏好：monthly＝要不要收每月學習報告；token＝信裡的退訂連結與「回到 App」連結用（每人一組亂數，不含會員編號）。
CREATE TABLE IF NOT EXISTS mail_prefs (
  member_sub TEXT PRIMARY KEY,
  monthly INTEGER NOT NULL DEFAULT 1,
  token TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL
);

-- 每月學習報告：每人每月一列（同一個月不會重複寄）。state：wait 等著寄｜sent 已寄｜skip 不用寄（沒信箱、已退訂）｜fail 寄不出去。
CREATE TABLE IF NOT EXISTS monthly_reports (
  month TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'wait',
  tries INTEGER NOT NULL DEFAULT 0,
  next_at TEXT NOT NULL DEFAULT '',
  sent_at TEXT,
  -- 從信裡點回 App 的第一次時間
  back_at TEXT,
  -- 這個月的數字（下個月拿來比較「比上個月多幾支」）
  stats TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (month, member_sub)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_monthly_wait ON monthly_reports(next_at) WHERE state = 'wait';

-- 每一堂教材什麼時候新增的（以前沒有記，算不出「這個月新增幾堂」）：新增教材的地方有十幾處，用觸發器一次全部記到。
CREATE TABLE IF NOT EXISTS lesson_added (
  lesson_id TEXT PRIMARY KEY,
  at TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_lesson_added_at ON lesson_added(at);
CREATE TRIGGER IF NOT EXISTS lessons_added_at AFTER INSERT ON lessons WHEN NEW.kind <> 'section'
BEGIN
  INSERT OR IGNORE INTO lesson_added (lesson_id, at) VALUES (NEW.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
