-- 全站任務用的行為紀錄（杜杜龍 2026-12-03）：觀摩別人的花園、觀摩優秀作品、逛後花園。每人每種行為＋對象只記一次。
CREATE TABLE member_events (
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_id, kind, ref)
);
