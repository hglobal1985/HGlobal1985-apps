-- 聊天第二階段（杜杜龍 2026-12-18）：寰宇總部秘書、連結預覽快取。
-- 設定（key → value）：secretary＝目前擔任「寰宇總部秘書」的會員（JSON：sub、name）。
CREATE TABLE IF NOT EXISTS chat_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;

-- 「寰宇總部秘書」是一個角色，不是某位會員：對話的另一方固定記成 @secretary，換人擔任時對話紀錄整個跟著角色走。
INSERT OR IGNORE INTO chat_people (sub, name, code, seen_at) VALUES ('@secretary', '寰宇總部秘書', 'SECRETARY0', '');

-- 連結預覽（標題、預覽圖網址）的快取：同一個網址全站只抓一次，不存圖片本身。
CREATE TABLE IF NOT EXISTS chat_link_og (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
) WITHOUT ROWID;
