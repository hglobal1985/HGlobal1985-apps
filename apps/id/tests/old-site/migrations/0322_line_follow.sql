-- 每個 LINE 帳號是不是官方帳號好友（杜杜龍 2026-12-22：LINE 登入時沒勾加好友，之後找不到加好友按鈕）。
-- follow／unfollow 事件直接記；沒有紀錄或超過一天，就向 LINE 查一次（取得個人資料，免費、不是推播）。
CREATE TABLE IF NOT EXISTS line_follow (
  line_user_id TEXT PRIMARY KEY,
  friend INTEGER NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
