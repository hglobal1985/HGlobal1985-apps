-- 食譜搬進杜杜龍的 LINE 雲頻道（杜杜龍 2026-12-21）：一道食譜＝一格「多張照片組」，第一張是封面，其他照片放 locker_item_photos。
ALTER TABLE locker_items ADD COLUMN photo_n INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS locker_item_photos (
  item_id TEXT NOT NULL,
  pos INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, pos)
);

-- 每道已發佈的食譜照片（照原本順序編號）
CREATE TABLE rcp_ph AS
  SELECT substr(m.owner_key, 5) AS rid, m.r2_key, m.width, m.height, m.bytes,
         ROW_NUMBER() OVER (PARTITION BY m.owner_key ORDER BY m.position, m.created_at) - 1 AS pos
  FROM cover_media m JOIN recipes r ON 'rcp:' || r.id = m.owner_key
  WHERE m.owner_kind = 'course' AND m.kind = 'image' AND r.status = 'published';

INSERT OR IGNORE INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, mime, bytes, bytes_before, width, height, source, created_by, created_name, body, level, photo_n, created_at)
  SELECT 'rcp' || r.id, '01a1c47e-ebf6-7329-ac6c-0b1af4f1ee80', '', 'image', r.title, p.r2_key,
         CASE WHEN p.r2_key LIKE '%.avif' THEN 'image/avif' WHEN p.r2_key LIKE '%.webp' THEN 'image/webp' ELSE 'image/jpeg' END,
         (SELECT SUM(bytes) FROM rcp_ph x WHERE x.rid = r.id), (SELECT SUM(bytes) FROM rcp_ph x WHERE x.rid = r.id),
         p.width, p.height, 'upload', r.author_sub, r.author_name, r.body, 'public',
         (SELECT COUNT(*) FROM rcp_ph x WHERE x.rid = r.id),
         replace(r.created_at, ' ', 'T') || '.000Z'
  FROM recipes r JOIN rcp_ph p ON p.rid = r.id AND p.pos = 0
  WHERE r.status = 'published';

INSERT OR IGNORE INTO locker_item_photos (item_id, pos, r2_key, width, height, bytes)
  SELECT 'rcp' || rid, pos, r2_key, width, height, bytes FROM rcp_ph WHERE pos > 0;

-- 新的分類標籤「食譜」🍲，每道食譜都貼上
INSERT OR IGNORE INTO file_cats (id, name) VALUES ('crecipe001', '食譜');
INSERT OR IGNORE INTO file_tag_links (id, no, emoji) SELECT (SELECT id FROM file_cats WHERE name = '食譜'), COALESCE(MAX(no), 0) + 1, '🍲' FROM file_tag_links;
INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at)
  SELECT i.id, (SELECT id FROM file_cats WHERE name = '食譜'), i.created_at FROM locker_items i WHERE i.id LIKE 'rcp%' AND i.photo_n > 0;

-- 舊食譜的照片紀錄（cover_media）先留著：預覽期間正式站的舊食譜頁照常顯示；舊頁停用後不再有人讀它們。
DROP TABLE rcp_ph;
