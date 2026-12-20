-- 連結沒有預覽圖時，用雲端瀏覽器截網頁畫面當縮圖（杜杜龍 2026-12-21「每一個檔案包含連結一律都要有預覽縮圖」）：截過幾次（最多試 3 次）。
ALTER TABLE locker_items ADD COLUMN shot_try INTEGER NOT NULL DEFAULT 0;
