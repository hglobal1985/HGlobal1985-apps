-- 音檔編輯頁上傳的人物照＝「分享者與會員綁定」的人物照，是同一個功能（杜杜龍 2026-12-07）。
-- 把音檔教材原本各自存的封面（cover_key／photo_key／photo_crop）搬進這位分享者的人物照（sharer_photos），教材上的欄位清空；檔案本身不動。
INSERT INTO sharer_photos (id, name_key, sharer_name, photo_key, photo_crop, cover_key, art_version, updated_by)
  SELECT lower(hex(randomblob(8))), lower(replace(replace(replace(trim(sharer), ' ', ''), char(9), ''), '　', '')), trim(sharer), photo_key, photo_crop, cover_key, art_version, 'migration'
  FROM lessons WHERE media_type = 'audio' AND cover_key IS NOT NULL AND trim(sharer) <> ''
    AND cover_key NOT IN (SELECT cover_key FROM sharer_photos WHERE cover_key IS NOT NULL)
  GROUP BY cover_key;
UPDATE lessons SET cover_key = NULL, photo_key = NULL, photo_crop = NULL WHERE media_type = 'audio' AND cover_key IS NOT NULL AND trim(sharer) <> '';
