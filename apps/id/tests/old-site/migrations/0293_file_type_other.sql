-- 課程檔案下載新增「其他」分類（杜杜龍 2026-12-19「不屬於文件類，要分類到「其他」」）：
-- 原本算「文件」、但副檔名不在文件清單裡的檔案，以及一般網頁連結，改成 other。
UPDATE file_meta SET ftype = 'other'
 WHERE ftype = 'doc' AND item_id IN (
   SELECT i.id FROM locker_items i WHERE i.owner_sub = 'fm-library' AND (
     i.kind = 'link' OR NOT (
       lower(i.name) LIKE '%.pdf' OR lower(i.name) LIKE '%.docx' OR lower(i.name) LIKE '%.doc' OR lower(i.name) LIKE '%.xlsx' OR lower(i.name) LIKE '%.xls'
       OR lower(i.name) LIKE '%.csv' OR lower(i.name) LIKE '%.txt' OR lower(i.name) LIKE '%.md' OR lower(i.name) LIKE '%.rtf' OR lower(i.name) LIKE '%.pages'
       OR lower(i.name) LIKE '%.numbers' OR lower(i.name) LIKE '%.odt' OR lower(i.name) LIKE '%.ods'
       OR i.mime LIKE 'application/pdf%' OR i.mime LIKE 'text/plain%' OR i.mime LIKE '%wordprocessingml%' OR i.mime LIKE '%spreadsheetml%' OR i.mime = 'application/msword' OR i.mime = 'application/vnd.ms-excel'
     )
   )
 );
