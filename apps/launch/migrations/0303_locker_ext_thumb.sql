-- 連結預覽圖抓不回來存（例如 Canva 擋伺服器下載縮圖）時，記下對方公開的縮圖網址，畫面直接顯示（杜杜龍 2026-12-20 Canva 預覽）。
ALTER TABLE locker_items ADD COLUMN ext_thumb TEXT;
