-- 邀請註冊頁（杜杜龍 2026-12-15）：每一次打開邀請連結都記一筆（算點擊次數、不同裝置數）；
-- invite_claims 多記「填好基本資料」的時間（名單狀態：已註冊／已完成基本資料）。
CREATE TABLE IF NOT EXISTS invite_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inviter_sub TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_invite_clicks_inviter ON invite_clicks (inviter_sub, created_at);
ALTER TABLE invite_claims ADD COLUMN done_at TEXT;
