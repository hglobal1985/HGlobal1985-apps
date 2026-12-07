-- 人物封面照一人可以多張（杜杜龍 2026-12-07：同一人可以上傳多張照片，每次顯示時隨機挑一張）。
-- 原本 sharer_photos 以名字鍵為主鍵（一人一張）；改成每張照片一列（id 為主鍵），名字鍵可重複。欄位意思不變。
CREATE TABLE sharer_photos_new (
  id TEXT PRIMARY KEY,
  name_key TEXT NOT NULL,
  sharer_name TEXT NOT NULL,
  photo_key TEXT,
  photo_crop TEXT,
  cover_key TEXT,
  art_version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO sharer_photos_new (id, name_key, sharer_name, photo_key, photo_crop, cover_key, art_version, updated_by, updated_at)
  SELECT lower(hex(randomblob(8))), name_key, sharer_name, photo_key, photo_crop, cover_key, art_version, updated_by, updated_at FROM sharer_photos;
DROP TABLE sharer_photos;
ALTER TABLE sharer_photos_new RENAME TO sharer_photos;
CREATE INDEX idx_sharer_photos_name ON sharer_photos(name_key);
