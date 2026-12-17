-- 儲存櫃「誰看得到」新增「自訂」（杜杜龍 2026-12-17）：level = 'custom' 時，level_rule 存自訂條件（JSON：所有會員、獎銜以上、中心、指定會員）。
ALTER TABLE locker_items ADD COLUMN level_rule TEXT;
ALTER TABLE locker_folders ADD COLUMN level_rule TEXT;
