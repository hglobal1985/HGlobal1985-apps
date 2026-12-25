-- 搜尋：意思一樣的詞（打其中一個，整組一起找）；大家在找什麼。
CREATE TABLE search_words (
  id TEXT PRIMARY KEY,
  words_json TEXT NOT NULL,              -- ["水機","益之源","淨水器"]
  pos INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE search_log (                -- 每天每個詞一列；不記是誰找的
  day TEXT NOT NULL,
  q TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  found INTEGER NOT NULL DEFAULT 0,      -- 找到幾筆；0＝沒有完全符合的
  PRIMARY KEY (day, q)
) WITHOUT ROWID;
