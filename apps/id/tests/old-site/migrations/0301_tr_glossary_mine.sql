-- 會員個人專屬的逐字稿關鍵字庫（杜杜龍 2026-12-20）：上傳者改自己逐字稿時學到的詞立即進這裡，只套用在他自己上傳的檔案；
-- 進全網共用詞庫（tr_glossary）仍要杜杜龍在「逐字稿改錯字審核」頁手動採用。
CREATE TABLE IF NOT EXISTS tr_glossary_mine (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  term TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  aliases TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE (sub, term)
);
CREATE INDEX IF NOT EXISTS idx_tr_glossary_mine_sub ON tr_glossary_mine (sub, updated_at);
