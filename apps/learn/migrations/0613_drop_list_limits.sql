-- 清單份數的限制整個拿掉（杜杜龍 2026-12-28）：後台的設定和它的修改紀錄一起清掉。
DELETE FROM settings WHERE key = 'lists';
DELETE FROM setting_log WHERE key = 'lists';
