-- 首頁短影音（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：
-- 教材按讚（全站同款讚；短影音右側的讚）、短影音行為紀錄（推薦演算法用）。演算法設定沿用 space_settings（k='reels'）。
CREATE TABLE lesson_likes (
  lesson_id TEXT NOT NULL,
  member_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (lesson_id, member_sub)
);
CREATE INDEX idx_lesson_likes_member ON lesson_likes(member_sub, created_at);

CREATE TABLE reel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  -- impression 出現在畫面／dwell 停留秒數／open 按「看完整版」／like unlike
  kind TEXT NOT NULL,
  sec REAL NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_reel_events_sub ON reel_events(sub, at);
