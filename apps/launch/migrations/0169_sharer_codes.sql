-- 未綁定會員的分享者臨時網址（杜杜龍 2026-12-06）：speaker＋7 位亂數，對應分享者名字鍵。綁定會員後仍保留、可並行使用。
-- 只存名字與亂數代碼，不含任何會員編號。
CREATE TABLE sharer_codes (
  code TEXT PRIMARY KEY,
  name_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
