-- 檔案儲存統一六項（杜杜龍 2026-12-20「六項全部做，一次到位」）。規則見 docs/rules/file-manager.md「六之十三」。
-- ① 雲頻道舊檔搬進底層檔案庫：0 還沒搬、1 搬好、-1 失敗一次、-2 不再試（檔案不見）。
ALTER TABLE locker_items ADD COLUMN blob_mig INTEGER NOT NULL DEFAULT 0;
-- ② 共用回收桶：會員雲頻道刪掉的檔案也進 file_trash；owner_sub＝原本是誰的（檔案總管＝fm-library）。
ALTER TABLE file_trash ADD COLUMN owner_sub TEXT NOT NULL DEFAULT 'fm-library';
CREATE INDEX IF NOT EXISTS file_trash_owner ON file_trash(owner_sub, deleted_at);
-- ③ 圖片（封面、EDM、相簿、課表）的回收桶：檔案先不刪，30 天後確定沒人在用才刪；期間可以救回。
CREATE TABLE IF NOT EXISTS image_trash (
  r2_key TEXT PRIMARY KEY,
  bytes INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  by_sub TEXT NOT NULL DEFAULT '',
  deleted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  purge_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS image_trash_purge ON image_trash(purge_at);
-- ④ 圖片內容一樣只存一份：每個圖片檔的內容指紋（比對重複用；r2_key 是現在的位置）。
CREATE TABLE IF NOT EXISTS image_hashes (
  r2_key TEXT PRIMARY KEY,
  etag TEXT NOT NULL DEFAULT '',
  hash TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS image_hashes_hash ON image_hashes(hash);
-- 同內容只存一份的紀錄（哪一張併到哪一張、省了多少；「我的空間」管理區顯示）。
CREATE TABLE IF NOT EXISTS image_dedupe_log (r2_key TEXT NOT NULL, kept_key TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));
