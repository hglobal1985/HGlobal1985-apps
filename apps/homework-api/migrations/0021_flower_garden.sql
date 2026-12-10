-- 花園（杜杜龍 2026-12-10）：一門課程一個花園，每朵花＝一次感謝。和「後花園」（gifts 等）完全分開，資料表一律 flower_ 開頭。
-- 只存 member_id、課程、種類、那句話、花的樣式、時間；不存 Amway 資料。
-- 要整個移除時：另寫一個 migration 執行 DROP TABLE flower_thanks; DROP TABLE flower_prefs;（見 docs/rules/homework-app.md「花園：移除方法」）。
CREATE TABLE flower_thanks (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL,
  from_member TEXT NOT NULL,
  to_member TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- thanks 謝謝／praise 讚美／big 大力表揚
  message TEXT NOT NULL DEFAULT '',   -- 附一句話（最多 80 字，可空白）
  style TEXT NOT NULL DEFAULT '',     -- 花的樣式（程式依種類＋收花人花圃配色決定）
  day TEXT NOT NULL,                  -- 台北日期 YYYY-MM-DD（每天次數用）
  week TEXT NOT NULL,                 -- 台北那一週的星期一 YYYY-MM-DD（大力表揚每週次數用）
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,                    -- 進「最近刪除」的時間（30 天後自動永久刪除）
  deleted_by TEXT,
  purged_at TEXT                      -- 永久刪除：內容立刻清空，只留「誰在哪天送過」到下週，次數限制才不會被刪除繞過
);
-- 同一天對同一人（包括自己）只能送 1 次：資料庫層也擋
CREATE UNIQUE INDEX flower_thanks_once_a_day ON flower_thanks (from_member, to_member, day);
CREATE INDEX flower_thanks_course ON flower_thanks (activity_id, to_member, created_at);
CREATE INDEX flower_thanks_sender ON flower_thanks (from_member, day);

-- 每人在每門課程的花園設定：隱藏我的花圃、上次看過的時間（「你有 N 朵新花」）
CREATE TABLE flower_prefs (
  member_id TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  seen_at TEXT,
  PRIMARY KEY (member_id, activity_id)
);
