-- LINE儲存櫃五種瀏覽權限（杜杜龍 2026-12-16）：每個檔案、每個資料夾各自設定，預設「我的團隊」。
-- level：public 公開（含訪客）／link 有連結的人／team 我的團隊／platinum 寰宇白金以上／private 只有自己。
-- level_pending：LINE 傳進來、還在等主人選權限的這一批（選了就清掉）。
ALTER TABLE locker_folders ADD COLUMN level TEXT NOT NULL DEFAULT 'team';
ALTER TABLE locker_items ADD COLUMN level TEXT NOT NULL DEFAULT 'team';
ALTER TABLE locker_items ADD COLUMN level_pending INTEGER NOT NULL DEFAULT 0;
-- 舊資料換算（杜杜龍選「照原本公開程度換算」）：原本公開給所有會員或完全公開（自己或上層資料夾）＝公開；其餘＝我的團隊。
WITH RECURSIVE pub(id) AS (
  SELECT id FROM locker_folders WHERE public >= 1
  UNION
  SELECT f.id FROM locker_folders f JOIN pub p ON f.parent_id = p.id
)
UPDATE locker_folders SET level = 'public' WHERE id IN (SELECT id FROM pub);
UPDATE locker_items SET level = 'public' WHERE public >= 1 OR folder_id IN (SELECT id FROM locker_folders WHERE level = 'public');
CREATE INDEX IF NOT EXISTS idx_locker_items_pending ON locker_items (owner_sub, level_pending);
