-- 同頻空間（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：動態牆的行為紀錄、收藏、不感興趣、演算法設定。
-- 按讚沿用 locker_item_likes（和檔案頁同一個讚，數字一致）。訪客不記錄。
CREATE TABLE space_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  item_id TEXT NOT NULL,
  -- impression 出現在畫面／dwell 停留秒數／open 打開／like unlike save unsave hide
  kind TEXT NOT NULL,
  sec REAL NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_space_events_sub ON space_events(sub, at);
CREATE INDEX idx_space_events_at ON space_events(at);

CREATE TABLE space_saves (
  sub TEXT NOT NULL,
  item_id TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (sub, item_id)
);
CREATE TABLE space_hides (
  sub TEXT NOT NULL,
  item_id TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (sub, item_id)
);
-- 演算法設定：k＝'settings'，v＝JSON（沒有＝程式內的預設值）。
CREATE TABLE space_settings (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
