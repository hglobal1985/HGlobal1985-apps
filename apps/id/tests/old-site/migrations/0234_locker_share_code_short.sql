-- 檔案網址亂碼改成 3 個字起跳、不夠用自動加長（杜杜龍 2026-12-12：/TW9475831/2026-k7m）。
-- 已經發出去的 5 個字網址（0233 那一版）記在 locker_share_alias，照樣打得開；檔案改配 3 個字的新編號。
CREATE TABLE IF NOT EXISTS locker_share_alias (
  owner_sub TEXT NOT NULL,
  code TEXT NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (owner_sub, code)
);
INSERT OR IGNORE INTO locker_share_alias (owner_sub, code, item_id) SELECT owner_sub, share_code, id FROM locker_items WHERE share_code IS NOT NULL;
UPDATE locker_items SET share_code = NULL WHERE share_code IS NOT NULL;
