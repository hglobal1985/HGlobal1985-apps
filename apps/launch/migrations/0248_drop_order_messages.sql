-- 報名留言功能已移除，舊的留言資料永久刪除（杜杜龍 2026-12-14 同意）。私人備註（note）與審核紀錄保留。
DELETE FROM order_events WHERE action = 'message';
DELETE FROM notifications WHERE type = 'order_msg';
