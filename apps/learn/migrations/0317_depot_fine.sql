-- 後台「課程檔案下載」的「可能重複」：看過、按了「不是重複」的那一組，下次不再列（負責：3 後台）
CREATE TABLE depot_fine (
  key TEXT PRIMARY KEY,                -- 那幾個檔案的編號，排好順序用 + 接起來；又多一個一樣的就是新的一組
  by_id TEXT NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;
