-- 影片的關鍵字（負責：3 後台）：AI 從標題和逐字稿讀出「在講什麼」；短影音推薦、三種身分的內容種類都用它。
CREATE TABLE words (                    -- 字典：每一個詞怎麼處理
  word TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'new',    -- new 還沒看過（照樣用）、on 留用、off 不要
  into_word TEXT,                       -- 併成哪一個詞
  at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE play_words (               -- 每一支影片的詞（同一支放在好幾門課只讀一次）
  play_id TEXT NOT NULL,
  word TEXT NOT NULL,
  src TEXT NOT NULL DEFAULT 'ai',       -- ai、me（人加的）
  pos INTEGER NOT NULL DEFAULT 0,       -- 最重要的排前面
  quote TEXT NOT NULL DEFAULT '',       -- 從逐字稿哪一句看到的
  sec REAL,                             -- 那一句在第幾秒
  at TEXT NOT NULL,
  PRIMARY KEY (play_id, word)
) WITHOUT ROWID;

CREATE TABLE play_word_state (          -- 每一支影片讀過了沒
  play_id TEXT PRIMARY KEY,
  basis TEXT NOT NULL DEFAULT '',       -- title 看標題讀的、tr 看逐字稿讀的
  locked INTEGER NOT NULL DEFAULT 0,    -- 人改過：AI 不再動它
  tries INTEGER NOT NULL DEFAULT 0,     -- 讀了幾次都沒讀出來
  at TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;
