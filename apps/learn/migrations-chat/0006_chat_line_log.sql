-- 聊天「LINE助理」分類（杜杜龍 2026-12-18）：會員和行動大學 LINE 官方帳號互傳的紀錄，從這天開始記（以前的 LINE 沒有留紀錄）。
-- 只記文字與「[照片]」這類標示；檔案本身只在會員的 LINE雲頻道，不存第二份。dir：in＝會員傳給官方帳號、out＝官方帳號回覆。
CREATE TABLE IF NOT EXISTS chat_line_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  line_user_id TEXT NOT NULL,
  dir TEXT NOT NULL,
  body TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_line_log_user ON chat_line_log(line_user_id, id);
