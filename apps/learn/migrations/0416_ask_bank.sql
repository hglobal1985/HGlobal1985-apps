-- 問答庫（杜杜龍 2026-12-28）：一樣的問題用存好的答案，不再問一次 AI；講師多了或少了課程才重新回答。
CREATE TABLE ask_bank (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                      -- person 人、lesson 影片、course 整堂課
  target_id TEXT NOT NULL,                 -- 人物編號（好幾個時用排最前面的）／播放編號／課程編號
  scope TEXT NOT NULL DEFAULT '',          -- 空白＝讀了全部的課；其他＝只讀他看得到的那幾筆，依權限分開存
  word TEXT NOT NULL,                      -- 問題拿掉空格和最後的標點
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  cites_json TEXT NOT NULL DEFAULT '[]',
  uses_json TEXT NOT NULL DEFAULT '[]',
  more TEXT NOT NULL DEFAULT '',
  said TEXT NOT NULL,                      -- 讀了哪幾筆回答的；不一樣＝有新內容
  pinned INTEGER NOT NULL DEFAULT 0,       -- 1＝人看過的標準答案，不會自動換掉
  none INTEGER NOT NULL DEFAULT 0,         -- 1＝課裡沒有講到；2＝後台看過了
  add_text TEXT NOT NULL DEFAULT '',       -- 講師本人補充的話
  add_by TEXT,
  first_id TEXT,                           -- 第一個問的人
  edit_id TEXT,                            -- 最後誰改過
  hits INTEGER NOT NULL DEFAULT 1,         -- 被問幾次
  used INTEGER NOT NULL DEFAULT 0,         -- 給第一個人以外的人用過幾次
  good INTEGER NOT NULL DEFAULT 0,
  bad INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX ask_bank_word ON ask_bank(kind, target_id, scope, word);
CREATE INDEX ask_bank_hot ON ask_bank(kind, target_id, scope, hits);
CREATE INDEX ask_bank_top ON ask_bank(hits);
CREATE INDEX ask_bank_bad ON ask_bank(bad) WHERE bad > 0;
CREATE INDEX ask_bank_none ON ask_bank(updated_at) WHERE none = 1;
CREATE INDEX ask_bank_pinned ON ask_bank(updated_at) WHERE pinned = 1;

-- 這個回答有沒有幫助：一個人一份答案說一次。
CREATE TABLE ask_votes (
  bank_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  good INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (bank_id, member_id)
) WITHOUT ROWID;
-- 我收藏的 AI 回答：收的時候那一份，之後別人刪掉也還在。
CREATE TABLE ask_keeps (
  member_id TEXT NOT NULL,
  ask_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, ask_id)
) WITHOUT ROWID;
-- 好問題獎勵：另外送的次數，當天的用完才用。
CREATE TABLE ai_gifts (
  member_id TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

ALTER TABLE asks ADD COLUMN bank_id TEXT;                 -- 用問答庫的哪一份
ALTER TABLE asks ADD COLUMN how TEXT NOT NULL DEFAULT ''; -- 次數怎麼算的：ai、new、hit、paid、mine、old、fixed；空白＝以前問的
CREATE INDEX asks_bank ON asks(bank_id) WHERE bank_id IS NOT NULL;
CREATE INDEX asks_at ON asks(at);
