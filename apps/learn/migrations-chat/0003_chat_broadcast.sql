-- 秘書群發（杜杜龍 2026-12-18）：秘書一鍵把同一則訊息發給全體會員或篩選條件（獎銜、中心）的會員。
-- 一筆＝一次群發；背景分批送，cursor＝送到哪一位（會員編號，依編號排序）。
CREATE TABLE IF NOT EXISTS chat_broadcasts (
  id INTEGER PRIMARY KEY,
  by_sub TEXT NOT NULL,
  by_name TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  ranks TEXT NOT NULL DEFAULT '[]',
  centers TEXT NOT NULL DEFAULT '[]',
  total INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  cursor TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'running',
  created_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_chat_people_rank ON chat_people(rank_label);
CREATE INDEX IF NOT EXISTS idx_chat_people_center_label ON chat_people(center_label);
