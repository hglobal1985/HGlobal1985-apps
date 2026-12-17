-- 逐字稿詞庫（杜杜龍 2026-12-17）：專有名詞的標準寫法與常見錯字。逐字稿與字幕顯示時自動換成標準寫法，原始辨識文字不動。
CREATE TABLE IF NOT EXISTS tr_glossary (
  id TEXT PRIMARY KEY,
  term TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  aliases TEXT NOT NULL DEFAULT '[]',
  hint INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tr_glossary_term ON tr_glossary(term);
