-- LINE 已綁定的人掛上「已綁定選單」（第一格容量統計，杜杜龍 2026-12-16）：記下目前掛的是哪一張選單，排程補掛還沒掛的。
ALTER TABLE line_binds ADD COLUMN menu_id TEXT NOT NULL DEFAULT '';
