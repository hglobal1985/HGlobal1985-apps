-- 搜尋：意思一樣的詞（打其中一個，整組一起找）；大家在找什麼；照意思找用的數字。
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
CREATE TABLE search_vecs (               -- 意思相近：每一筆文字變成一串數字，搜尋時比哪幾筆最接近
  kind TEXT NOT NULL,                    -- course lesson section series center intro edm photo；'' ＝記著上次做到哪個版本
  id TEXT NOT NULL,
  txt TEXT NOT NULL,                     -- 做的時候的文字；改過就重做
  vec TEXT NOT NULL,                     -- 1,024 個 -127～127 的數字，base64
  PRIMARY KEY (kind, id)
);
