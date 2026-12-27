-- 「我的書櫃」已依杜杜龍指示永久移除（2026-12-15：程式與資料全部刪除，不保留）。
-- 先刪子資料表，再刪主表；IF EXISTS 讓重跑或新環境都不會出錯。
DROP INDEX IF EXISTS idx_library_items;
DROP TABLE IF EXISTS library_items;
DROP TABLE IF EXISTS library_invites;
DROP TABLE IF EXISTS libraries;

-- 「打開我的書櫃」功能體驗徽章：功能已不存在，徽章條件、會員取得紀錄與使用次數一併刪除。
DELETE FROM member_achievements WHERE achievement_id IN (SELECT id FROM achievements WHERE condition_type = 'feature_used' AND feature = 'bookshelf_view');
DELETE FROM achievements WHERE condition_type = 'feature_used' AND feature = 'bookshelf_view';
DELETE FROM feature_uses WHERE feature = 'bookshelf_view';

-- 畫面設定裡的「書櫃鑰匙門檻」（app.libraryKeyBadges）拿掉。
UPDATE ui_settings SET value = json_remove(value, '$.app.libraryKeyBadges') WHERE key = 'ui_config' AND json_valid(value) AND json_extract(value, '$.app.libraryKeyBadges') IS NOT NULL;

-- 指向書櫃頁的通知（短網址只能指向分類／系列／中心，不會有書櫃）。
DELETE FROM notifications WHERE link LIKE '/library%' OR link LIKE '%/bookcase';
