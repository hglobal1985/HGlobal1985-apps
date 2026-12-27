-- 短影音「幾秒開始播」（杜杜龍 2026-12-23 iPhone 會員反應瓢蟲轉很久）：每天、每支、每種手機的加總，不記是誰。只增加新表。
-- first：1＝剛打開 App 的第一支（播放程式要重新下載，本來就比較慢）。b1～b8＝1／2／4／8 秒內開始的次數，n－(b1＋b2＋b4＋b8)＝超過 8 秒；fails＝等超過 3 秒沒等到就滑走。
CREATE TABLE IF NOT EXISTS reel_starts (
  day TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  plat TEXT NOT NULL,
  first INTEGER NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  secs REAL NOT NULL DEFAULT 0,
  b1 INTEGER NOT NULL DEFAULT 0,
  b2 INTEGER NOT NULL DEFAULT 0,
  b4 INTEGER NOT NULL DEFAULT 0,
  b8 INTEGER NOT NULL DEFAULT 0,
  fails INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, lesson_id, plat, first)
) WITHOUT ROWID;
