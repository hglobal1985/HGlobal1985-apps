-- 儲存櫃綁定改成「傳會員編號＋在行動大學按『是我』確認」（杜杜龍 2026-12-12，規則見 docs/rules/line-locker.md）。
-- LINE（之後微信也一樣）收到會員編號時先記一筆綁定申請，會員在「我 › 儲存櫃」按「是我」才真的綁定；按「不是我」就刪掉。
-- 只存會員代號（sub），不存會員編號；申請 30 分鐘後失效，每天例行清理刪掉。
CREATE TABLE locker_bind_requests (
  id TEXT PRIMARY KEY,
  chat_user_id TEXT NOT NULL UNIQUE,      -- LINE 的 userId（微信用 wx:openid）；同一個帳號只留最新一筆申請
  chat_name TEXT NOT NULL DEFAULT '',     -- 聊天軟體上的顯示名稱（給會員確認「是不是我」）
  member_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_locker_bind_requests_member ON locker_bind_requests(member_sub, created_at);
