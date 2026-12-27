-- 解除 LINE 綁定後記住「這位會員的 LINE 已經是官方帳號好友」（杜杜龍 2026-12-16 建議二）：
-- 重新綁定時 App 的綁定畫面直接跳到第 2 步「取連結」，不用再按「加好友」。封鎖官方帳號（unfollow）就刪掉。
CREATE TABLE IF NOT EXISTS line_friends (
  member_sub TEXT NOT NULL,
  line_user_id TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (member_sub, line_user_id)
);
CREATE INDEX IF NOT EXISTS idx_line_friends_user ON line_friends(line_user_id);
