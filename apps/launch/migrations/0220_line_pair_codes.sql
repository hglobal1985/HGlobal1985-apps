-- LINE 綁定的第二種方式（杜杜龍 2026-12-11）：會員在行動大學產生一組 6 位數的一次性綁定碼，把它傳給官方 LINE 帳號就完成綁定。
-- 10 分鐘內有效、用過就刪；一位會員同時只有一組。
CREATE TABLE line_pair_codes (
  code TEXT PRIMARY KEY,
  member_sub TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_line_pair_codes_member ON line_pair_codes(member_sub);
