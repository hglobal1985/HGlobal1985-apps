-- 短影音分享短代碼（杜杜龍 2026-12-22）：/reel/代碼 ＝ 哪一堂教材＋從第幾秒開始。
-- 同一堂、同一個開始秒數永遠同一個代碼；代碼 3 個字起跳（小寫英文＋數字，去掉容易看錯的 0 o 1 l i），用不夠再自動加長。
CREATE TABLE IF NOT EXISTS reel_codes (
  code TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  start INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (lesson_id, start)
);
