-- Line儲存櫃新規則（杜杜龍 2026-12-12）：
-- ① 單一檔案／資料夾可以「公開給所有會員」（public＝1；資料夾公開＝裡面各層都公開）；
-- ② 特殊指定會員的容量（優先於依獎銜分級的容量；gb＝0 表示不限）；
-- ③ 會員看過哪一版的使用規則（第一次使用要先看規則）。
ALTER TABLE locker_items ADD COLUMN public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locker_folders ADD COLUMN public INTEGER NOT NULL DEFAULT 0;
CREATE TABLE locker_quota_overrides (
  member_sub TEXT PRIMARY KEY,
  gb REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  set_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
ALTER TABLE member_prefs ADD COLUMN locker_terms INTEGER NOT NULL DEFAULT 0;
