-- LINE 下方選單「小編專區」（杜杜龍 2026-12-16，規則見 docs/rules/line-locker.md「小編專區」）：
-- 中心或團隊管理員按了「EDM」或「課表（選月份）」之後，接下來 30 分鐘內傳的照片直接上架到他的中心。每個 LINE 帳號最多一筆，上架完就刪。
CREATE TABLE IF NOT EXISTS line_editor_mode (
  line_user_id TEXT PRIMARY KEY,
  member_sub TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- edm｜schedule
  ym TEXT NOT NULL DEFAULT '',        -- 課表的月份，例 2026-12
  center_key TEXT NOT NULL,
  center_label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
