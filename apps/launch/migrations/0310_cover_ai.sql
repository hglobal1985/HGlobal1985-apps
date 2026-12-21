-- AI 挑封面（杜杜龍 2026-12-21）：每支影片抽幾格畫面，由 AI 評分，留前 5 名給編輯「5 選 1」，第 1 名自動當封面。
-- target：lesson:<教材編號>（YouTube／Mux 教材）或 blob:<檔案指紋>（Line儲存櫃／檔案下載的影片檔）。
-- basis：挑的時候影片的來源與剪輯時間；改了影片或時間就重挑。
-- status：done 挑好、fail 失敗（tries 次數，隔一段時間再試）、skip 不需要。
-- cands：前 5 名 JSON [{key, sec, score, parts, reason}]；chosen：目前用第幾名（0 起算，編輯可改）。
CREATE TABLE IF NOT EXISTS cover_picks (
  target TEXT PRIMARY KEY,
  basis TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  cands TEXT NOT NULL DEFAULT '[]',
  chosen INTEGER NOT NULL DEFAULT 0,
  manual INTEGER NOT NULL DEFAULT 0,
  tries INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cover_picks_at ON cover_picks(at);
-- AI 挑中的秒數（第二順位：你指定的那一格 thumb_second ＞ AI 挑的 ai_second ＞ 開始時間＋20 秒）。
ALTER TABLE lessons ADD COLUMN ai_second REAL;
