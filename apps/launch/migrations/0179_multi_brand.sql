-- 品牌改成可複選（杜杜龍 2026-12-07，全站適用：教材卡與區塊）。
-- brand_ids：用逗號分隔的品牌編號（依勾選順序）；brand_id 保留為「第一個品牌」（封面 logo、品牌資訊卡、成交百寶箱排序照舊用它）。
ALTER TABLE courses ADD COLUMN brand_ids TEXT NOT NULL DEFAULT '';
UPDATE courses SET brand_ids = brand_id WHERE brand_id IS NOT NULL AND brand_id <> '';
ALTER TABLE lessons ADD COLUMN brand_ids TEXT NOT NULL DEFAULT '';
UPDATE lessons SET brand_ids = brand_id WHERE brand_id IS NOT NULL AND brand_id <> '';

-- 系列套用範本裡舊的單選 brandId 改成複選 brandIds（之後在該系列新增課程沿用）。
UPDATE series_settings
SET template = json_set(json_remove(template, '$.brandId'), '$.brandIds',
  CASE WHEN COALESCE(json_extract(template, '$.brandId'), '') = '' THEN json('[]') ELSE json_array(json_extract(template, '$.brandId')) END)
WHERE json_valid(template) AND json_type(template, '$.brandId') IS NOT NULL;
