-- 通知重新規劃第 3 階段（杜杜龍 2026-12-06）：
-- daily_jobs＝每天只跑一次的排程佔位（每日待辦摘要）；保留 30 天。
-- idx_notifications_created＝依建立時間找待推播、待寄信、每日摘要的通知。
CREATE TABLE IF NOT EXISTS daily_jobs (
  name TEXT NOT NULL,
  day TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (name, day)
);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);
