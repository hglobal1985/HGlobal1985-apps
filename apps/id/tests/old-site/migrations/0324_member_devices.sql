-- 會員使用的裝置（杜杜龍 2026-12-22：排除程式問題用）：每位會員每種裝置一筆，記第一次與最近一次使用時間。
CREATE TABLE member_devices (
  member_sub TEXT NOT NULL,
  dkey TEXT NOT NULL,
  info TEXT NOT NULL DEFAULT '{}',
  first_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (member_sub, dkey)
);
