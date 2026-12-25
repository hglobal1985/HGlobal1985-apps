-- 秘書群發多兩種篩選（杜杜龍 2026-12-18「另外還有哪一些推薦的篩選條件直接補上」）：培訓系統、加入年份（JSON 陣列）。
ALTER TABLE chat_broadcasts ADD COLUMN systems TEXT NOT NULL DEFAULT '[]';
ALTER TABLE chat_broadcasts ADD COLUMN years TEXT NOT NULL DEFAULT '[]';
