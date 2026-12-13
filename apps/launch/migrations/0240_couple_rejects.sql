-- 夫妻自動配對建議「不是夫妻」的排除紀錄（杜杜龍 2026-12-13）：表揚大會上台者名單裡相鄰的兩人被按「不是夫妻」後記在這裡，
-- 之後不再建議這一對，並跳過前一位、往後繼續配對。pair_key＝兩人名字鍵（去空白、轉小寫）排序後用「|」相連。只存名字，不存 Amway 資料。
CREATE TABLE IF NOT EXISTS couple_rejects (
  pair_key TEXT PRIMARY KEY,
  a_name TEXT NOT NULL,
  b_name TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
