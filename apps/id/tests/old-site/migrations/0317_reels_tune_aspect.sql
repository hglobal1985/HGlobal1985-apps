-- 短影音播放頻率（杜杜龍 2026-12-22）：四大專區／系列／課程／區塊各自的倍數；沒有這一列＝1。
CREATE TABLE IF NOT EXISTS reel_weights (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  w REAL NOT NULL,
  PRIMARY KEY (scope, key)
);
-- 影片寬高比快取（寬÷高）：YouTube 用 oEmbed（shorts 網址）判斷、Mux 用資產的 aspect_ratio；查到一次就存著。
CREATE TABLE IF NOT EXISTS media_aspects (
  ref TEXT PRIMARY KEY,
  ratio REAL NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
