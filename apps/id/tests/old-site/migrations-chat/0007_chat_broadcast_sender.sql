-- 群發開放給有中心職務的夥伴（杜杜龍 2026-12-18）：sender＝用誰的身分發。空字串＝「寰宇總部秘書」（秘書群發）；其他＝發的人自己（會員 sub）。
ALTER TABLE chat_broadcasts ADD COLUMN sender TEXT NOT NULL DEFAULT '';
