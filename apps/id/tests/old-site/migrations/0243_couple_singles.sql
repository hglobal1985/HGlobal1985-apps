-- 夫妻配對建議的「單身」標記（杜杜龍 2026-12-13）：被標成單身的人不再列入可能是夫妻的配對。
-- 只有行動大學的超級管理員看得到，不公開、不寫入中央會員系統。name_key＝名字去空白、轉小寫。
CREATE TABLE IF NOT EXISTS couple_singles (
  name_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
