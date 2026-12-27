-- 上手／會後會名字的不同寫法（杜杜龍 2026-12-13 選 C：系統自動找＋杜杜龍逐一審核）。
-- name_merge_rejects：按過「不是同一人」的兩個寫法，之後不再建議。pair_key＝種類|兩個寫法正規化後排序以「|」相連。
-- name_aliases：已合併的寫法 → 保留的名字（審核人員規則比對用；合併紀錄正本在會員中心，這裡只是同步的對照，只存名字、不存任何會員資料）。
CREATE TABLE IF NOT EXISTS name_merge_rejects (
  pair_key TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  a_name TEXT NOT NULL,
  b_name TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS name_aliases (
  type TEXT NOT NULL,
  alias_norm TEXT NOT NULL,
  canonical TEXT NOT NULL,
  PRIMARY KEY (type, alias_norm)
);
