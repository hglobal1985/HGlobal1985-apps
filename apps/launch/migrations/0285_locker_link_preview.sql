-- 儲存櫃連結的預覽圖與站內播放（杜杜龍 2026-12-18）：
-- embed_url＝Facebook／Instagram 影片的官方嵌入播放器網址（不是影片就空著）；preview_at＝已經抓過預覽圖的時間（抓不到也記，不會一直重試）。
ALTER TABLE locker_items ADD COLUMN embed_url TEXT;
ALTER TABLE locker_items ADD COLUMN preview_at TEXT;
