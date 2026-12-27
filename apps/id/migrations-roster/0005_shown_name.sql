-- 沒填本名的會員，畫面上暫時顯示登入帳號（LINE、Google、Apple）帶來的名稱（杜杜龍 2026-12-27）；填了本名就是本名。
-- display 是現算的欄位，拿掉再加回來不會動到任何一筆資料，也沒有索引用到它。
-- 名稱像信箱、像電話的不顯示（大家都看得到），兩種都沒有的寫「新朋友」；太長的只留前面 30 個字。
ALTER TABLE persons DROP COLUMN display;
ALTER TABLE persons ADD COLUMN display TEXT GENERATED ALWAYS AS (
  CASE WHEN registered = 0 THEN name
    WHEN trim(COALESCE(legal_name, '')) <> '' THEN legal_name
    WHEN trim(name) = '' OR name LIKE '%_@_%._%' OR name GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*' THEN '新朋友'
    ELSE substr(trim(name), 1, 30) END) VIRTUAL;

-- 用這個名稱也搜尋得到他：補上拆字（做法和 names.ts 的 partsWork 一樣）。
INSERT OR IGNORE INTO person_parts (part, member_id)
WITH RECURSIVE s(part, member_id) AS (
  SELECT n.norm, n.member_id FROM person_names n JOIN persons p ON p.id = n.member_id
  WHERE n.kind = 'name' AND p.registered = 1 AND p.state <> 'gone' AND trim(COALESCE(p.legal_name, '')) = '' AND p.display <> '新朋友'
  UNION SELECT substr(part, 2), member_id FROM s WHERE length(part) > 1)
SELECT part, member_id FROM s WHERE part <> '';
