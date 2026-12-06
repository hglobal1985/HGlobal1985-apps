-- 通知全面重新規劃（杜杜龍 2026-12-06）：
-- 1. 舊通知全部刪除（杜杜龍決定第 10 題「全部刪除」），新架構從零開始。
-- 2. 每則通知建立時就標明種類（type），不再靠標題猜；group_key＋cnt＝同類合併（徽章每天一則、同一門課 6 小時內的更新一則）。
-- 3. 角色型通知（總部、會長共用一則）不再新增：一律寄給每個人各自一則，各自已讀。
-- 4. notice_log＝發送紀錄，取代「已送出〇〇通知」這類回報給自己的通知。
DELETE FROM notifications;
ALTER TABLE notifications ADD COLUMN type TEXT NOT NULL DEFAULT 'system';
ALTER TABLE notifications ADD COLUMN group_key TEXT;
ALTER TABLE notifications ADD COLUMN cnt INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_notifications_group ON notifications(recipient_sub, group_key, created_at);
CREATE TABLE IF NOT EXISTS notice_log (
  id TEXT PRIMARY KEY,
  actor_sub TEXT,
  actor_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  sent INTEGER NOT NULL DEFAULT 0,
  merged INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_notice_log_actor ON notice_log(actor_sub, created_at);
