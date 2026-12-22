-- 短影音推薦後台、關鍵字、成效（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）。只新增、不改舊資料，正式站舊程式照常運作。
-- 推薦設定本身在 space_settings（k='reels-rec'）；這裡是修改紀錄（可以回到任何一次）。
CREATE TABLE IF NOT EXISTS reel_rec_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  by_sub TEXT NOT NULL DEFAULT '',
  by_name TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  doc TEXT NOT NULL
);
-- 每支影片的關鍵字：src ai＝AI 抓的、me＝人工加的；quote＝AI 從哪一句看到的、sec＝那一句在影片的第幾秒。
CREATE TABLE IF NOT EXISTS lesson_keywords (
  lesson_id TEXT NOT NULL,
  word TEXT NOT NULL,
  src TEXT NOT NULL DEFAULT 'ai',
  quote TEXT NOT NULL DEFAULT '',
  sec REAL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (lesson_id, word)
);
CREATE INDEX IF NOT EXISTS idx_lesson_keywords_word ON lesson_keywords(word);
-- 抓關鍵字的進度：basis title＝用標題簡介、tr＝用逐字稿；locked＝人工改過，AI 不再動。
CREATE TABLE IF NOT EXISTS lesson_kw_state (
  lesson_id TEXT PRIMARY KEY,
  basis TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  tries INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- 關鍵字字典：status new 還沒看過／on 留用／off 不要；into_word＝併進哪個詞。
CREATE TABLE IF NOT EXISTS kw_words (
  word TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'new',
  into_word TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- 短影音成效：每天、每支、每種身分的次數（who：non 非安麗會員、guest 訪客、con 消費者、biz 經營者、adm 管理員自己）。不記是誰。
CREATE TABLE IF NOT EXISTS reel_day (
  day TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  who TEXT NOT NULL,
  shows INTEGER NOT NULL DEFAULT 0,
  skips INTEGER NOT NULL DEFAULT 0,
  s10 INTEGER NOT NULL DEFAULT 0,
  s30 INTEGER NOT NULL DEFAULT 0,
  fulls INTEGER NOT NULL DEFAULT 0,
  agains INTEGER NOT NULL DEFAULT 0,
  secs REAL NOT NULL DEFAULT 0,
  opens INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, lesson_id, who)
);
CREATE TABLE IF NOT EXISTS reel_hour (
  day TEXT NOT NULL,
  hour INTEGER NOT NULL,
  who TEXT NOT NULL,
  shows INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, hour, who)
);
-- 這一段試看有多長（秒；0＝舊版沒帶，照設定的長度算）。
ALTER TABLE reel_events ADD COLUMN clip REAL NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_reel_events_at ON reel_events(at);
-- 「說一句話就能改」是試用功能：先只開給超級管理員，不好用就到「設定 › 預覽版與功能開關」關掉。
INSERT OR IGNORE INTO feature_flags (key, mode, updated_by) VALUES ('reels_rec_say', 'super', 'system');
-- 成效統計算到滑動紀錄的第幾筆（core/reel-stats.ts 每次從這裡接著算）。
INSERT OR IGNORE INTO space_settings (k, v) VALUES ('reel-roll', '0');
