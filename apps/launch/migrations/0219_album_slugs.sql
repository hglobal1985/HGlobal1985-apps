-- 「檔案與相簿」每個類別、資料夾、自建相簿的自訂網址名稱（杜杜龍 2026-12-11）：
-- 網址＝/album/上一層…/這一層；沒自訂就用預設（類別用代碼、資料夾用名稱）。target＝group:類別代碼，或資料夾編號（center:…、series:…、album:… 等）。
-- Line儲存櫃的會員資料夾與裡面的資料夾，網址名稱存在 lockers.slug、locker_folders.slug。
CREATE TABLE album_slugs (
  target TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
