-- 報名明細頁已永久移除（杜杜龍 2026-12-14）：舊通知裡連到 /orders/{報名編號} 的，改成連到那筆報名的課程頁。
UPDATE notifications
SET link = '/course/' || (SELECT i.course_id FROM order_items i WHERE i.order_id = substr(notifications.link, 9) LIMIT 1)
WHERE link LIKE '/orders/%'
  AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = substr(notifications.link, 9));
