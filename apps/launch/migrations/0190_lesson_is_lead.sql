-- 教材的「主講」勾選（杜杜龍 2026-12-09）：同一門課只能一堂；課程卡、列表等只顯示一位主講人的地方用這一堂的分享者。
ALTER TABLE lessons ADD COLUMN is_lead INTEGER NOT NULL DEFAULT 0;
