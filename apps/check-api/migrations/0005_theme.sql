-- 畫面風格（杜杜龍 2026-12-01 更正）：每份作業一個風格，只有該作業的管理員能改，學員不能切換。
ALTER TABLE activities ADD COLUMN theme TEXT NOT NULL DEFAULT 'garden';
