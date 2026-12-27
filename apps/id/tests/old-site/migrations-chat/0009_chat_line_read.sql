-- 聊天「AI助理(LINE)」的已讀位置（杜杜龍 2026-12-20「沒有讀過的訊息也要顯示紅色泡泡」）：每位會員看到第幾筆 chat_line_log。
CREATE TABLE IF NOT EXISTS chat_line_read (
  sub TEXT PRIMARY KEY,
  last_id INTEGER NOT NULL DEFAULT 0
);
